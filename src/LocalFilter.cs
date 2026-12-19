using System.Buffers.Binary;
using System.Diagnostics;
using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
namespace XuanVoice;

// The model never receives the user's path or file name. It only sees a padded
// 48 kHz working copy. Jobs are independent of the recognition / capture queue.
internal sealed partial class LocalFilter:IDisposable {
    const string Digest="75E11FA16445F560CB6B021521DDB89E89270D13B83089705D98776F58FD7915";
    const int Prefix=4800,Tail=7200;
    readonly string exe,dir;
    readonly Dictionary<string,RunState> runs=new();
    public bool Available {get;private set;}
    sealed class RunState(string folder){
        public string Folder=>folder;
        public string Output=>Path.Combine(folder,"out","input.wav");
        public readonly CancellationTokenSource Cancel=new();
        public Task<object>? Work;
    }
    public LocalFilter(string file,string workspace){
        exe=file;
        dir=Path.Combine(workspace,"降噪临时");
        try{
            if(Directory.Exists(dir)&&!Reparse(dir))
                foreach(var sub in Directory.EnumerateDirectories(dir))
                    if(Regex.IsMatch(Path.GetFileName(sub),"^[a-f0-9]{32}$"))Clean(sub);
            Available=Installed();
        }catch(IOException){}catch(UnauthorizedAccessException){}
    }
    static bool Reparse(string path)=>(File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0;
    static void Clean(string path){
        try{
            if(!Directory.Exists(path)||Reparse(path))return;
            string nested=Path.Combine(path,"out");
            if(Directory.Exists(nested)&&!Reparse(nested)){
                File.Delete(Path.Combine(nested,"input.wav"));Directory.Delete(nested);
            }
            File.Delete(Path.Combine(path,"input.wav"));Directory.Delete(path);
        }catch(IOException){}catch(UnauthorizedAccessException){}
    }
    public Task<object> Run(JsonElement a,string? path){
        if(!Available)throw new IOException("本地 AI 降噪组件缺失或校验失败，可改用快速模式或保留原声");
        string id=a.Id();
        if(runs.ContainsKey(id)||runs.Count>=4)throw new IOException("已有降噪任务，请稍后重试");
        var job=new RunState(Path.Combine(dir,Guid.NewGuid().ToString("N")));
        runs.Add(id,job);
        var token=job.Cancel.Token;
        return job.Work=Task.Run(async()=>{
            var n=a.Num("count");var from=a.Num("from");
            if(n<=0||from<0||n>190*48000||(path==null&&n>15*48000))throw new InvalidDataException("降噪采样范围无效");
            Directory.CreateDirectory(dir);
            if(Reparse(dir))throw new IOException("临时目录不能是链接");
            Directory.CreateDirectory(Path.Combine(job.Folder,"out"));
            using(var input=new WaveFile(Path.Combine(job.Folder,"input.wav"),id)){
                input.Append(new byte[2*Prefix]);
                if(path!=null){
                    using var src=File.OpenRead(path);
                    if(44+2L*(from+(long)n)>src.Length)throw new IOException("原录音长度不足");
                    src.Position=44+2L*from;
                    for(int off=0;off<n;off+=240000){
                        token.ThrowIfCancellationRequested();
                        var bytes=new byte[2*Math.Min(240000,n-off)];
                        src.ReadExactly(bytes);Scale(bytes);input.Append(bytes);
                    }
                }else{
                    var bytes=Convert.FromBase64String(a.Str("pcm"));
                    if(bytes.Length!=n*2)throw new InvalidDataException("测试片段长度有误");
                    Scale(bytes);input.Append(bytes);
                }
                // -D aligns the beginning but consumes 1440 samples at the end.
                input.Append(new byte[2*(Tail+(480-n%480)%480)]);
            }
            var info=new ProcessStartInfo(exe){
                WorkingDirectory=job.Folder,UseShellExecute=false,CreateNoWindow=true,
                WindowStyle=ProcessWindowStyle.Hidden,RedirectStandardError=true,RedirectStandardOutput=true
            };
            foreach(string item in new[]{"-D","-a",Math.Clamp(a.Num("db"),1,80).ToString(CultureInfo.InvariantCulture),"-o","out","input.wav"})
                info.ArgumentList.Add(item);
            token.ThrowIfCancellationRequested();
            using var verified=OpenVerified();
            using var proc=Process.Start(info)??throw new IOException("启动本地降噪组件失败");
            try{proc.PriorityClass=ProcessPriorityClass.BelowNormal;}catch(Exception){}
            using var timeout=CancellationTokenSource.CreateLinkedTokenSource(token);
            timeout.CancelAfter(TimeSpan.FromSeconds(45+2.0*n/48000));
            using var stop=timeout.Token.Register(()=>{try{if(!proc.HasExited)proc.Kill();}catch(Exception){}});
            var err=proc.StandardError.BaseStream.CopyToAsync(Stream.Null);
            var log=proc.StandardOutput.BaseStream.CopyToAsync(Stream.Null);
            await proc.WaitForExitAsync();
            await Task.WhenAll(err,log);
            token.ThrowIfCancellationRequested();
            if(timeout.IsCancellationRequested)throw new IOException("本地降噪超时，请重试或改用快速模式");
            if(proc.ExitCode!=0||!File.Exists(job.Output))throw new IOException("本地降噪未完成，原声已保留");
            using var output=File.OpenRead(job.Output);
            var header=new byte[44];output.ReadExactly(header);
            if(!header.AsSpan(36,4).SequenceEqual("data"u8)||BinaryPrimitives.ReadInt32LittleEndian(header.AsSpan(24))!=48000||
                BinaryPrimitives.ReadInt16LittleEndian(header.AsSpan(22))!=1||BinaryPrimitives.ReadInt16LittleEndian(header.AsSpan(34))!=16||
                output.Length<44+2L*(Prefix+n))throw new InvalidDataException("降噪格式或采样长度不符");
            return (object)new {samples=n,model="DeepFilterNet3",gain=1.25};
        });
    }
    static void Scale(byte[] data){
        // Allow headroom for peaks in the model's 16-bit output. The DSP stage
        // undoes this gain in floating point, before loudness & limiting.
        var samples=System.Runtime.InteropServices.MemoryMarshal.Cast<byte,short>(data);
        for(int i=0;i<samples.Length;i++)samples[i]=(short)Math.Round(samples[i]*.8);
    }
    public string Read(JsonElement a){
        if(!runs.TryGetValue(a.Id(),out var job)||job.Work?.IsCompletedSuccessfully!=true)throw new IOException("降噪结果尚未就绪");
        return Workspace.ReadAt(job.Output,a,Prefix);
    }
    public void Release(string id){
        if(!runs.Remove(id,out var job))return;
        job.Cancel.Cancel();
        if(job.Work?.IsCompleted==false)_=job.Work.ContinueWith(_=>{Clean(job.Folder);job.Cancel.Dispose();});
        else {Clean(job.Folder);job.Cancel.Dispose();}
    }
    public void CancelAll(){foreach(var k in runs.Keys.ToArray())Release(k);}
    public void Dispose(){
        var pending=runs.Values.ToList();
        CancelAll();
        foreach(var task in pending){
            try{task.Work?.Wait(1800);}catch(AggregateException){}
            Clean(task.Folder);
        }
    }
}
