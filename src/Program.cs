using System.Reflection;
using System.Runtime.InteropServices;
using System.Diagnostics;
using System.Text.Json;
using System.Text;
using System.Threading.Channels;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System.Drawing;
using System.Windows.Forms;
namespace XuanVoice;

static class Program {
    [STAThread]
    static void Main(){
        ApplicationConfiguration.Initialize();
        using var single=new Mutex(true,"ShixuanPrompter_Portable_v1",out bool first);
        if(!first){ MessageBox.Show("念稿器已打开，请切换到原窗口。","是暄念稿器");return; }
        try{Application.Run(new Shell());}
        catch(Exception ex){
            MessageBox.Show("启动遇到问题。请将程序解压到有写入权限的目录后再运行。\n"+ex.Message,"是暄念稿器");
        }
    }
}
internal sealed class Shell:Form {
    const string Origin="https://read.xuan.invalid";
    readonly string data,model,profile,scripts;
    readonly Dictionary<string,string> recentScripts=new();
    readonly WebView2 web =new(){Dock=DockStyle.Fill,DefaultBackgroundColor=Color.FromArgb(246,247,249)};
    readonly Workspace store;
    readonly LocalFilter filter;
    readonly Channel<Action> jobs=Channel.CreateUnbounded<Action>(new UnboundedChannelOptions{SingleReader=true,SingleWriter=true});
    SpeechEngine? asr;
    int token=-1;
    bool closing,full,mini;
    FormWindowState savedState;
    Rectangle normal,miniNormal;
    bool priorPin;
    readonly byte[] page;
    static Stream Resource(string n)=>Assembly.GetExecutingAssembly().GetManifestResourceStream("xuan."+n)!;
    public Shell(){
        Text="是暄念稿器";
        var baseDir=Path.GetFullPath(AppContext.BaseDirectory);
        scripts=Path.Combine(baseDir,"剧本");
        data=Path.Combine(baseDir,"数据");model=Path.Combine(baseDir,"离线识别");
        profile=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"ShixuanPrompter","WebProfile");
        string workspace=Path.Combine(data,"工作区");
        string voiceRoot=Path.Combine(baseDir,"录音");
        store=new Workspace(workspace,voiceRoot);
        filter=new LocalFilter(Path.Combine(baseDir,"可选组件","DeepFilterNet","deep-filter.exe"),workspace);
        // Match the shell to the last appearance while the local page is starting.
        try{
            using var prior=JsonDocument.Parse(store.Load() is { Length: >0 } raw?raw:"{}");
            if(prior.RootElement.TryGetProperty("prefs",out var saved)&&saved.ValueKind==JsonValueKind.Object
                &&saved.TryGetProperty("light",out var light)&&light.ValueKind==JsonValueKind.False){
                lightTheme=false;
                web.DefaultBackgroundColor=Color.FromArgb(21,22,25);
            }
        }catch(JsonException){}
        HandleCreated+=(_,_)=>SetTitleBar(lightTheme);
        using(var r=Resource("page")){using var b=new MemoryStream();r.CopyTo(b);page=b.ToArray();}
        using(var ico=Resource("icon"))Icon=new Icon(ico);
        BackColor=web.DefaultBackgroundColor;
        StartPosition=FormStartPosition.CenterScreen;
        var area=(Screen.PrimaryScreen?.WorkingArea)??new Rectangle(0,0,1280,800);
        var scale=DeviceDpi/96.0;
        Size=new Size((int)Math.Min(1480*scale,area.Width*.92),(int)Math.Min(980*scale,area.Height*.925));
        MinimumSize=new Size(500,400);
        Controls.Add(web);
        Shown+=async (_,_)=>await Init();
        FormClosing+=OnClose;
        FormClosed+=(_,_)=>{closing=true;jobs.Writer.TryComplete();filter.Dispose();store.Dispose();web.Dispose();};
        _=Task.Run(async ()=>{await foreach(var act in jobs.Reader.ReadAllAsync()){try{act();}catch(Exception ex){Publish(new{topic="speech-error",reason=ex.Message});}}asr?.Dispose();});
    }
    void OnClose(object? sender,FormClosingEventArgs e){
        if(closing||store.Raw==null&&store.Export==null)return;
        e.Cancel=true;
        Publish(new{topic="close-request"});
    }
    async Task Init(){
        try{
            var opts=new CoreWebView2EnvironmentOptions();
            opts.AdditionalBrowserArguments="--disable-background-networking --disable-component-update";
            opts.Language="zh-CN";
            var env=await CoreWebView2Environment.CreateAsync(null,profile,opts);
            await web.EnsureCoreWebView2Async(env);
            var core=web.CoreWebView2;
            core.Settings.AreDevToolsEnabled=false;
            core.Settings.AreDefaultContextMenusEnabled=false;
            core.Settings.AreBrowserAcceleratorKeysEnabled=false;
            core.Settings.IsStatusBarEnabled=false;core.Settings.IsWebMessageEnabled=true;
            core.Settings.IsZoomControlEnabled=false;
            core.Settings.IsPasswordAutosaveEnabled=false;
            core.Settings.IsGeneralAutofillEnabled=false;
            core.Settings.AreHostObjectsAllowed=false;
            core.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All);
            core.WebResourceRequested+=(_,args)=>{
                var uri=args.Request.Uri;
                if(uri==Origin+"/"||uri==Origin+"/index.html"){
                    args.Response=env.CreateWebResourceResponse(new MemoryStream(page),200,"OK","Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff");
                }else if(!uri.StartsWith("data:")&&!uri.StartsWith("blob:")){
                    args.Response=env.CreateWebResourceResponse(new MemoryStream(),404,"Not Found","Content-Type: text/plain");
                }
            };
            core.NavigationStarting+=(_,e)=>{if(e.Uri!=Origin+"/"&&e.Uri!=Origin+"/index.html")e.Cancel=true;};
            core.NewWindowRequested+=(_,e)=>e.Handled=true;
            core.PermissionRequested+=(_,e)=>{
                e.SavesInProfile=false;
                if(e.PermissionKind!=CoreWebView2PermissionKind.Microphone||!e.Uri.StartsWith(Origin+"/")){
                    e.State=CoreWebView2PermissionState.Deny;return;
                }
                if(!micAllowed){
                    var yes=MessageBox.Show(this,"允许念稿器在本次打开期间使用麦克风吗？\n\n录音与测试均在本机处理。效果测试可能使用临时文件，不加入录音库。正式录音会保存原声。","麦克风权限",MessageBoxButtons.YesNo,MessageBoxIcon.Question);
                    micAllowed=yes==DialogResult.Yes;
                }
                e.State=micAllowed?CoreWebView2PermissionState.Allow:CoreWebView2PermissionState.Deny;
            };
            core.WebMessageReceived+=(_,e)=>{if(e.Source==Origin+"/"||e.Source==Origin+"/index.html")Receive(e.WebMessageAsJson);};
            core.ProcessFailed+=(_,e)=>{if(e.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited){store.Raw?.Dispose();store.Raw=null;store.Export?.Dispose();store.Export=null;filter.CancelAll();store.CancelRender();core.Reload();}};
            web.AllowExternalDrop=true;
            core.Navigate(Origin+"/");
            if(File.Exists(Path.Combine(model,"tokens.txt")))jobs.Writer.TryWrite(()=>{asr=new SpeechEngine(model);Publish(new{topic="model-ready"});});
        }catch(Exception err){
            MessageBox.Show(this,"请检查本机 Microsoft Edge WebView2 运行时。\n"+err.Message,"念稿器启动失败");
            Close();
        }
    }
    bool micAllowed=false;
    void Publish(object v){
        if(closing||IsDisposed||!IsHandleCreated)return;
        try{
            if(InvokeRequired){BeginInvoke((Action)(()=>Publish(v)));return;}
            web.CoreWebView2?.PostWebMessageAsJson(JsonSerializer.Serialize(v));
        }catch(Exception ex)when(ex is InvalidOperationException or System.Runtime.InteropServices.COMException){}
    }
    bool lightTheme=true;
    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr window,int attr,ref int value,int size);
    void SetTitleBar(bool light){
        lightTheme=light;
        if(!IsHandleCreated||!OperatingSystem.IsWindowsVersionAtLeast(10,0,19041))return;
        int dark=light?0:1;
        DwmSetWindowAttribute(Handle,20,ref dark,sizeof(int));
        if(OperatingSystem.IsWindowsVersionAtLeast(10,0,22000)){
            int background=ColorTranslator.ToWin32(light?Color.White:Color.FromArgb(30,31,35));
            int caption=ColorTranslator.ToWin32(light?Color.FromArgb(30,34,43):Color.FromArgb(242,243,246));
            DwmSetWindowAttribute(Handle,35,ref background,sizeof(int));
            DwmSetWindowAttribute(Handle,36,ref caption,sizeof(int));
        }
    }
    void Fullscreen(){
        if(mini)ToggleMini();
        if(!full){
            savedState=WindowState;normal=WindowState==FormWindowState.Normal?Bounds:RestoreBounds;
            var area=Screen.FromControl(this).Bounds;
            WindowState=FormWindowState.Normal;FormBorderStyle=FormBorderStyle.None;Bounds=area;full=true;
        }else{
            FormBorderStyle=FormBorderStyle.Sizable;Bounds=normal;WindowState=savedState;full=false;SetTitleBar(lightTheme);
        }
    }
    void ToggleMini(){
        if(full)Fullscreen();
        if(!mini){
            savedState=WindowState;miniNormal=WindowState==FormWindowState.Normal?Bounds:RestoreBounds;priorPin=TopMost;
            WindowState=FormWindowState.Normal;TopMost=true;mini=true;
            var a=Screen.FromControl(this).WorkingArea;
            int w=(int)Math.Min(a.Width*.83,780*DeviceDpi/96f);
            int h=(int)Math.Min(a.Height*.75,465*DeviceDpi/96f);
            Bounds=new Rectangle(a.Left+(a.Width-w)/2,a.Top+26,w,h);
        }else{
            TopMost=priorPin;Bounds=miniNormal;WindowState=savedState;mini=false;
        }
    }
    private void Receive(string source){
        int rid=0;
        void Reply(object? value=null){if(rid>0)Publish(new{rid,ok=true,value});}
        void Error(string reason){
            if(rid>0)Publish(new{rid,ok=false,reason});
            else Publish(new{topic="record-error",reason});
        }
        void Dispatch(Action work){
            jobs.Writer.TryWrite(()=>{try{work();Reply();}catch(Exception ex){Error(ex.Message);}});
        }
        try{
            using var doc=JsonDocument.Parse(source);
            var el=doc.RootElement;
            rid=el.Num("rid");string op=el.Str("op");
            if(string.IsNullOrWhiteSpace(op))return;
            var a=el.GetProperty("arg");
            switch(op){
                case "microphones": Reply(CaptureDevices.List()); break;
                case "info":
                    Reply(new{root=store.Root,state=store.Load(),hasModel=File.Exists(Path.Combine(model,"tokens.txt")),modelReady=asr!=null,noiseModel=filter.Available});break;
                case "save":store.Save(a);Reply();break;
                case "appearance":SetTitleBar(a.Flag("light"));Reply();break;
                case "folder":store.Open(a.Str("type"));Reply();break;
                case "scripts":{
                    recentScripts.Clear();
                    if(Directory.Exists(scripts)){
                      foreach(var file in new DirectoryInfo(scripts).EnumerateFiles()
                        .Where(x=>(x.Attributes&(FileAttributes.Hidden|FileAttributes.ReparsePoint|FileAttributes.System))==0&&!x.Name.StartsWith("~$")&&new[]{".docx",".txt",".md",".srt",".vtt"}.Contains(x.Extension.ToLowerInvariant()))
                        .OrderByDescending(x=>x.LastWriteTime).Take(60)){
                          recentScripts[Guid.NewGuid().ToString("N")]=file.FullName;
                      }
                    }
                    Reply(recentScripts.Select(pair=>new{code=pair.Key,name=Path.GetFileName(pair.Value)}).ToList());break;
                }
                case "script":{
                    var code=a.Str("code");
                    if(!recentScripts.TryGetValue(code,out var file)||!File.Exists(file))throw new IOException("文件已移动，请重新选择");
                    var info=new FileInfo(file);
                    if((info.Attributes&FileAttributes.ReparsePoint)!=0||info.Length>20*1024*1024)throw new IOException("此文件请用「选择文稿」手动打开");
                    Reply(new{name=info.Name,data=Convert.ToBase64String(File.ReadAllBytes(info.FullName))});break;
                }
                case "front":TopMost=!TopMost;Reply(new{pin=TopMost,mini,full});break;
                case "fullscreen":Fullscreen();Reply(new{pin=TopMost,mini,full});break;
                case "compact":ToggleMini();Reply(new{pin=TopMost,mini,full});break;
                case "audioOpen":Reply(store.Begin(a,a.Flag("export")));break;
                case "audioEnd":Reply(store.Finish(a,a.Flag("export")));break;
                case "read":Reply(store.Read(a));break;
                case "filterInstall":{
                    _=Task.Run(async()=>{try{await filter.InstallAsync();Reply(filter.Available);}catch(Exception ex){Error(ex.Message);}});
                    break;
                }
                case "filterRun":{
                    var args=a.Clone();
                    string? path=string.IsNullOrEmpty(a.Str("pcm"))?store.RawPath(a.Id("raw")):null;
                    var running=filter.Run(args,path);
                    _=Task.Run(async()=>{try{Reply(await running);}catch(Exception ex){Error(ex.Message);}});
                    break;
                }
                case "filterRead":Reply(filter.Read(a));break;
                case "filterRelease":filter.Release(a.Id());Reply();break;
                case "renderOpen":store.StartRender(a);Reply();break;
                case "renderWrite":store.WriteRender(a);Reply();break;
                case "renderEnd":Reply(store.FinishRender(a));break;
                case "renderAbort":store.CancelRender(a.Id());Reply();break;
                case "rawNote":store.RawNote(a);Reply();break;
                case "trashPurge":Reply(store.Purge(a));break;
                case "write":{
                    var clip=store.Export??throw new IOException("导出文件未就绪");
                    if(a.Id()!=clip.ID)throw new IOException("文件标识不符");
                    clip.Append(Convert.FromBase64String(a.Str("pcm")));Reply();break;
                }
                case "startSpeech":{
                    int epoch=a.Num("epoch");
                    Dispatch(()=>{
                        if(asr==null)throw new IOException("离线识别模型没有加载，请检查念稿器的离线识别目录");
                        asr.Reset();token=epoch;
                    });
                    break;
                }
                case "pcm":{
                    int epoch=a.Num("epoch",-1);
                    byte[] bytes=Convert.FromBase64String(a.Str("pcm"));
                    if(bytes.Length>48000)throw new InvalidDataException("语音包过长");
                    if(a.Flag("keep")){
                        if(store.Raw==null||store.Raw.ID!=a.Id())throw new IOException("录音文件尚未打开");
                        store.Raw.Append(bytes);
                    }
                    if(epoch>=0)jobs.Writer.TryWrite(()=>{if(token==epoch)asr?.Feed(bytes,48000,Emit);});
                    Reply();break;
                }
                case "flushSpeech":{
                    int epoch=a.Num("epoch");
                    Dispatch(()=>{
                        if(epoch==token){
                            asr?.Feed(new byte[96000],48000,Emit);
                            token=-1;
                        }
                    });break;
                }
                case "bye":
                    if(store.Raw==null&&store.Export==null){Reply();closing=true;Close();}break;
                default:Error("无法识别的操作");break;
            }
        }catch(Exception ex){Error(ex.Message);}
    }
    void Emit(string text,int segment,string[] tokens,float[] times,double offset,double t)
      =>Publish(new {topic="words",epoch=token,text,segment,tokens,times,offset,t});
}
