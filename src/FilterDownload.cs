using System.Net.Http;
using System.Security.Cryptography;

namespace XuanVoice;

internal sealed partial class LocalFilter {
    // Optional dependency. No network access on startup, capture, playback or export.
    const string ReleaseUrl="https://github.com/Rikorose/DeepFilterNet/releases/download/v0.5.6/deep-filter-0.5.6-x86_64-pc-windows-msvc.exe";
    const int DownloadSize=26912256;
    int installing;

    string ComponentFolder=>Path.GetDirectoryName(exe)!;
    void CheckFolder(){
        if(Reparse(Path.GetDirectoryName(ComponentFolder)!)||Reparse(ComponentFolder))
            throw new IOException("可选组件目录不能是链接。");
    }
    FileStream OpenVerified(){
        CheckFolder();
        if(Reparse(exe))throw new IOException("降噪组件不能是链接。");
        var input=File.OpenRead(exe);
        try{
            if(input.Length!=DownloadSize||Convert.ToHexString(SHA256.HashData(input))!=Digest)
                throw new IOException("现有 AI 降噪组件未通过校验。请移走该文件后重新安装。");
            return input;
        }catch{input.Dispose();throw;}
    }
    bool Installed(){
        if(!File.Exists(exe))return false;
        using var checkedFile=OpenVerified();
        return true;
    }
    public async Task InstallAsync(){
        if(Interlocked.Exchange(ref installing,1)!=0)throw new IOException("正在安装，请稍候。");
        try{
            if(Installed()){Available=true;return;}
            var root=Path.GetDirectoryName(ComponentFolder)!;
            Directory.CreateDirectory(root);
            if(Reparse(root))throw new IOException("可选组件目录不能是链接。");
            Directory.CreateDirectory(ComponentFolder);
            CheckFolder();
            using var client=new HttpClient(new HttpClientHandler{UseCookies=false}){
                Timeout=TimeSpan.FromMinutes(2),MaxResponseContentBufferSize=DownloadSize
            };
            byte[] bytes;
            try{bytes=await client.GetByteArrayAsync(ReleaseUrl);}
            catch(Exception ex)when(ex is HttpRequestException or OperationCanceledException){
                throw new IOException("未能从 GitHub 下载组件，可稍后重试或使用快速模式。",ex);
            }
            if(bytes.Length!=DownloadSize||Convert.ToHexString(SHA256.HashData(bytes))!=Digest)
                throw new IOException("下载的 AI 降噪组件未通过校验，已取消安装。");
            CheckFolder();
            string temp=Path.Combine(ComponentFolder,Guid.NewGuid().ToString("N")+".tmp");
            using(var output=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
                try{await output.WriteAsync(bytes);}
                catch{output.Dispose();File.Delete(temp);throw;}
            }
            try{File.Move(temp,exe);}
            finally{File.Delete(temp);}
            Available=Installed();
        }finally{Interlocked.Exchange(ref installing,0);}
    }
}
