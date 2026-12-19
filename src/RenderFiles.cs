using System.Text.Json;
using System.Text.RegularExpressions;
namespace XuanVoice;

internal sealed partial class Workspace {
    string Enhanced=>Path.Combine(home,"优化录音");
    string Logs=>Path.Combine(home,"处理记录");
    WaveFile? render;
    string? renderingRaw;
    static void CheckDirectory(string path){
        if(Directory.Exists(path)&&(File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)
            throw new IOException("录音子目录是链接，操作已停止");
    }
    string? FindRecording(string id,bool processed=false){
        var dir=processed?Enhanced:Section(false);
        if(!Directory.Exists(dir))return null;
        CheckDirectory(dir);
        var files=Directory.EnumerateFiles(dir,"*_"+id+".wav",SearchOption.TopDirectoryOnly)
            .Where(p=>Path.GetFileName(p).EndsWith("_"+id+".wav",StringComparison.OrdinalIgnoreCase)).Take(2).ToArray();
        if(files.Length>1)throw new IOException("找到多个同编号录音，请检查文件");
        if(files.Length==0)return null;
        CheckFile(files[0]);return files[0];
    }
    public string RawPath(string raw)=>FindRecording(raw)??throw new FileNotFoundException("找不到原始录音，请检查原始录音目录");
    static void CheckFile(string path){
        if((File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)throw new IOException("录音文件不能是链接");
    }
    public void StartRender(JsonElement a){
        if(render!=null)throw new IOException("还有一条录音正在保存");
        var id=a.Id();var raw=a.Id("raw");var path=RawPath(raw);
        if(id==raw||FindRecording(id)!=null||FindRecording(id,true)!=null)throw new IOException("优化录音编号重复");
        if(new FileInfo(path).Length!=44+2L*a.Num("samples"))throw new IOException("原录音长度与记录不符");
        Directory.CreateDirectory(Enhanced);CheckDirectory(Enhanced);
        render=new WaveFile(Path.Combine(Enhanced,$"美化_{raw}_{id}.wav.part"),id);
        renderingRaw=raw;
    }
    public void WriteRender(JsonElement a){
        if(render==null||render.ID!=a.Id())throw new IOException("未找到优化录音任务");
        render.Append(Convert.FromBase64String(a.Str("pcm")));
    }
    public object FinishRender(JsonElement a){
        if(render==null||render.ID!=a.Id()||renderingRaw!=a.Id("raw"))throw new IOException("优化录音任务不匹配");
        int samples=render.Count;
        if(samples!=a.Num("samples")||new FileInfo(RawPath(renderingRaw)).Length!=44+2L*samples)
            throw new InvalidDataException("优化录音与原声采样数不一致");
        var id=render.ID;var name=Path.ChangeExtension(render.FileName,null);
        render.Dispose();
        Directory.CreateDirectory(Logs);CheckDirectory(Logs);
        var log=Path.Combine(Logs,Path.GetFileNameWithoutExtension(name)+".json");
        Keys.Atomic(log,a.GetRawText());
        File.Move(render.FileName,name);
        render=null;renderingRaw=null;known[id]=name;
        return new {name,id,samples};
    }
    public void RawNote(JsonElement a){
        var id=a.Id();
        if(new FileInfo(RawPath(id)).Length!=44+2L*a.Num("samples"))throw new IOException("原始录音长度不一致");
        Directory.CreateDirectory(Logs);CheckDirectory(Logs);
        string path=Path.Combine(Logs,"原声_"+id+".json");
        if(!File.Exists(path))Keys.Atomic(path,a.GetRawText());
    }
    public void CancelRender(string? id=null){
        if(render==null||id!=null&&render.ID!=id)return;
        var clip=render;render=null;renderingRaw=null;
        try{clip.Dispose();File.Delete(clip.FileName);}catch(IOException){}
    }

    // The UI passes only two identifiers. Re-read the durable recycle entry and
    // re-check ALL projects. Never use a path from a manuscript / recycle entry.
    public object Purge(JsonElement a){
        var binId=a.Id();var project=a.Id("project");
        using var doc=JsonDocument.Parse(File.ReadAllText(meta));
        var projects=doc.RootElement.GetProperty("projects").EnumerateArray().ToArray();
        var owner=projects.Single(p=>p.Str("id")==project);
        var entry=owner.GetProperty("trash").EnumerateArray().Single(e=>e.Str("id")==binId);
        var raw=entry.Id("src");
        if(entry.GetProperty("source").Id()!=raw||raw!=a.Id("raw"))throw new IOException("仅整条回收的录音可以清除文件");
        if(Raw?.ID==raw||renderingRaw==raw)throw new IOException("录音正在保存，请稍后再试");
        foreach(var p in projects){
            if(p.GetProperty("sources").EnumerateArray().Any(s=>s.Str("id")==raw||s.TryGetProperty("render",out var r)&&r.ValueKind==JsonValueKind.Object&&r.Str("id")==raw)
                ||p.GetProperty("versions").EnumerateObject().Any(row=>row.Value.EnumerateArray().Any(v=>v.Str("src")==raw))
                ||p.Str("id")!=project&&p.TryGetProperty("trash",out var other)&&other.EnumerateArray().Any(t=>t.Str("src")==raw))
                throw new IOException("另有文稿、句子或回收站引用这条录音，文件已保留");
        }
        CheckDirectory(home);CheckDirectory(Section(false));CheckDirectory(Enhanced);CheckDirectory(Logs);
        var original=FindRecording(raw);
        if(original!=null){
            int samples=entry.GetProperty("source").Num("length",-1);
            if(samples<0||new FileInfo(original).Length!=44+2L*samples||
               !Regex.IsMatch(Path.GetFileName(original),@"^\d{8}_\d{6}_.+_"+raw+@"\.wav$"))
                throw new IOException("原文件名或长度有变动，未清除文件。请先核对录音目录。");
        }
        var owned=new List<string>();
        var pattern=new Regex("^美化_"+raw+@"_([a-f0-9]{20,32})\.(wav|json|wav\.part)$");
        foreach(string directory in new[]{Enhanced,Logs}){
            if(!Directory.Exists(directory))continue;
            foreach(var file in Directory.EnumerateFiles(directory,"美化_"+raw+"_*")){
                var match=pattern.Match(Path.GetFileName(file));
                if(!match.Success||(directory==Logs)!=(match.Groups[2].Value=="json"))continue;
                var derived=match.Groups[1].Value;
                foreach(var p in projects){
                    if(p.GetProperty("sources").EnumerateArray().Any(s=>Uses(s,derived))||
                       p.TryGetProperty("trash",out var other)&&other.EnumerateArray().Any(t=>t.Str("src")!=raw&&t.TryGetProperty("source",out var s)&&Uses(s,derived)))
                        throw new IOException("优化音频仍被其他录音引用，文件已保留");
                }
                owned.Add(file);
            }
        }
        var note=Path.Combine(Logs,"原声_"+raw+".json");
        if(File.Exists(note))owned.Add(note);
        if(original!=null)owned.Add(original);
        foreach(var file in owned)CheckFile(file);
        foreach(var file in owned)File.Delete(file);
        foreach(var key in known.Where(x=>owned.Contains(x.Value)).Select(x=>x.Key).ToArray())known.Remove(key);
        return new {files=owned.Count};
    }
    static bool Uses(JsonElement src,string id)=>src.ValueKind==JsonValueKind.Object&&
        (src.Str("id")==id||src.TryGetProperty("render",out var r)&&r.ValueKind==JsonValueKind.Object&&r.Str("id")==id);
}
