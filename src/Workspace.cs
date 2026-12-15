using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Diagnostics;
namespace XuanVoice;

internal static class Keys {
    public static string Str(this JsonElement el,string k) => el.TryGetProperty(k,out var p)&&p.ValueKind==JsonValueKind.String ? p.GetString()??"" : "";
    public static int Num(this JsonElement el,string k,int def=0)=>el.TryGetProperty(k,out var p)&&p.TryGetInt32(out var n)?n:def;
    public static bool Flag(this JsonElement el,string k)=>el.TryGetProperty(k,out var p)&&p.ValueKind==JsonValueKind.True;
    public static string Id(this JsonElement el){
        var id=el.Str("id");
        if(!Regex.IsMatch(id,"^[a-f0-9]{20,32}$"))throw new InvalidDataException("录音编号无效");
        return id;
    }
    public static string Clean(string title){
        var ret=new string(title.Normalize().Where(c=>!Path.GetInvalidFileNameChars().Contains(c)&&!char.IsControl(c)).Take(46).ToArray()).Trim().TrimEnd(' ','.');
        return string.IsNullOrWhiteSpace(ret)?"未命名":ret;
    }
    public static void Atomic(string p,string data){
        Directory.CreateDirectory(Path.GetDirectoryName(p)!);
        string temp=p+"."+Guid.NewGuid().ToString("N")+".tmp";
        File.WriteAllText(temp,data,new UTF8Encoding(false));
        if(File.Exists(p))File.Replace(temp,p,p+".bak",true);
        else File.Move(temp,p);
    }
}

internal sealed class WaveFile:IDisposable{
    public string FileName{get;}
    public string ID{get;}
    public int Count=>checked((int)((f.Length-44)/2));
    readonly FileStream f;
    bool closed=false;
    long last=0;
    public WaveFile(string path,string id){
        FileName=path;ID=id;
        f=new FileStream(path,FileMode.CreateNew,FileAccess.Write,FileShare.Read,65536);
        f.Write(new byte[44]);Header(true);
    }
    void Header(bool force){
        int size=checked((int)f.Length);
        if(!force && size-last<96000)return;
        last=size;f.Position=0;
        using var b=new BinaryWriter(f,Encoding.ASCII,true);
        b.Write("RIFF"u8);b.Write(size-8);b.Write("WAVEfmt "u8);b.Write(16);b.Write((short)1);
        b.Write((short)1);b.Write(48000);b.Write(96000);b.Write((short)2);b.Write((short)16);
        b.Write("data"u8);b.Write(size-44);
        b.Flush();f.Position=size;
    }
    public void Append(byte[] pcm){
        if(closed||pcm.Length%2!=0||pcm.Length>2097152)throw new InvalidDataException("录音数据错误");
        if(f.Length+pcm.Length>=int.MaxValue-4096)throw new IOException("本条录音过长，请先另存并分段继续");
        f.Write(pcm);
        Header(false);
    }
    public void Dispose(){
        if(closed)return;closed=true;
        try{Header(true);f.Flush(true);}finally{f.Dispose();}
    }
}

internal sealed class Workspace:IDisposable {
    readonly string home,meta;
    readonly Dictionary<string,string> known=new();
    public WaveFile? Raw,Export;
    public Workspace(string storage,string root){
        home=Path.GetFullPath(root);
        meta=Path.Combine(storage,"稿件与选句.json");
    }
    public string Root=>home;
    string Section(bool export)=>Path.Combine(home,export?"导出":"原始录音");
    public void Open(string which){
        var dir=which=="export"?Section(true):which=="raw"?Section(false):home;
        Directory.CreateDirectory(dir);
        Process.Start(new ProcessStartInfo{FileName=dir,UseShellExecute=true});
    }
    public string Load(){
        foreach(var name in new[]{meta,meta+".bak"}){
            try{
                if(File.Exists(name)){
                    string src=File.ReadAllText(name);using var d=JsonDocument.Parse(src);
                    if(d.RootElement.ValueKind==JsonValueKind.Object&&d.RootElement.TryGetProperty("projects",out _))return src;
                }
            }catch(Exception ex)when(ex is JsonException or IOException){}
        }
        return "";
    }
    public void Save(JsonElement json){
        if(!json.TryGetProperty("projects",out var projects)||projects.ValueKind!=JsonValueKind.Array||projects.GetArrayLength()<1)throw new InvalidDataException("稿件为空");
        Keys.Atomic(meta,json.GetRawText());
    }
    public object Begin(JsonElement a,bool export){
        if((export?Export:Raw)!=null)throw new IOException("已有一条录音还未保存");
        string id=a.Id(),folder=Section(export),kind=Keys.Clean(a.Str("label")),title=Keys.Clean(a.Str("title"));
        Directory.CreateDirectory(folder);
        var time=DateTime.Now.ToString("yyyyMMdd_HHmmss",CultureInfo.InvariantCulture);
        string name=Path.Combine(folder,$"{time}_{title}_{kind}_{id}.wav");
        var file=new WaveFile(name,id);
        if(export)Export=file;else Raw=file;
        known[id]=name;
        return new {id,name};
    }
    public object Finish(JsonElement a,bool export){
        var clip=export?Export:Raw;
        if(clip==null || a.Id()!=clip.ID)throw new InvalidDataException("录音编号不一致");
        int samples=clip.Count;
        if(export)Export=null;else Raw=null;
        clip.Dispose();
        if(export){
            foreach(var ext in new[]{"srt","csv","txt"}){
                var text=a.Str(ext);if(string.IsNullOrEmpty(text))continue;
                var note=Path.ChangeExtension(clip.FileName,ext);
                File.WriteAllText(note,text,new UTF8Encoding(true));
            }
        }
        return new {id=clip.ID, name=clip.FileName,samples};
    }
    public string Read(JsonElement a){
        string id=a.Id();
        if(!known.TryGetValue(id,out var p)||!File.Exists(p)){
            var d=Section(false);
            if(!Directory.Exists(d))throw new FileNotFoundException("原录音目录不存在");
            p=Directory.EnumerateFiles(d,"*_"+id+".wav",SearchOption.TopDirectoryOnly).FirstOrDefault();
            if(p==null)throw new FileNotFoundException("找不到原录音，请确认没有移动原文件");
            known[id]=p;
        }
        using var f=new FileStream(p,FileMode.Open,FileAccess.Read,FileShare.ReadWrite);
        long offset=Math.Max(0L,a.Num("from"))*2+44;
        int n=Math.Clamp(a.Num("count"),0,512000)*2;
        if(offset+n>f.Length)throw new InvalidDataException("原录音长度有变化");
        var buf=new byte[n];f.Position=offset;f.ReadExactly(buf);
        return Convert.ToBase64String(buf);
    }
    public void Dispose(){Raw?.Dispose();Export?.Dispose();}
}
