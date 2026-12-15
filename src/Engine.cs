using SherpaOnnx;
using System.Runtime.InteropServices;
using System.Diagnostics;
using System.Text.Json;
using System.Text;
namespace XuanVoice;

internal sealed class SpeechEngine : IDisposable
{
    OnlineRecognizer rec;
    OnlineStream? stream;
    string text = "";
    int segment = 0;
    int hops = 0, baseHop=0;
    double sent=0;
    public SpeechEngine(string dir)
    {
        // Keep native model filenames ASCII even if the tool folder has a Chinese name.

        string Asset(string name) {
            string file=Path.Combine(dir,name);
            if(!File.Exists(file) || new FileInfo(file).Length<1000) throw new IOException("离线识别文件不完整");
            var expected=name switch{
               "decoder.onnx"=>"67D37EEDEB20ACA87EA41682849649C174601B45E3DBDF16C2170DE7F3B4B89D",
               "encoder.onnx"=>"1870FAD66D2D7B0D9EA8045859DDD32621D505D363B3242A9DE13183809751CB",
               "joiner.onnx"=>"7C00AFC5450290D0E0DF2BDA461A20C6891110B9F111291396ED57559DB8B4E9",
               _=>"6722BD1585F46F84456B29C3550A343A3CC375B971645773C02ED8E0B4E2405C"
            };
            using var data=File.OpenRead(file);
            if(Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(data))!=expected)throw new IOException("离线模型文件校验失败，请检查 "+name);
            return name;
        }
        var conf=new OnlineRecognizerConfig();
        conf.FeatConfig.SampleRate=16000;
        conf.FeatConfig.FeatureDim=80;
        conf.ModelConfig.Transducer.Encoder=Asset("encoder.onnx");
        conf.ModelConfig.Transducer.Decoder=Asset("decoder.onnx");
        conf.ModelConfig.Transducer.Joiner=Asset("joiner.onnx");
        conf.ModelConfig.Tokens=Asset("tokens.txt");
        conf.ModelConfig.NumThreads=2;
        conf.ModelConfig.Provider="cpu";
        conf.ModelConfig.Debug=0;
        conf.ModelConfig.ModelType="";
        conf.DecodingMethod="greedy_search";
        conf.EnableEndpoint=1;
        conf.Rule1MinTrailingSilence=3.0f;
        conf.Rule2MinTrailingSilence=1.1f;
        conf.Rule3MinUtteranceLength=32.0f;
        var prior=Directory.GetCurrentDirectory();
        try{Directory.SetCurrentDirectory(dir);rec=new OnlineRecognizer(conf);}
        finally{Directory.SetCurrentDirectory(prior);}
        Reset();
    }
    public void Reset(){
        stream?.Dispose();
        stream=rec.CreateStream();
        text="";segment=0;hops=0;baseHop=0;sent=0;
    }
    public void Feed(byte[] bytes,int hz,Action<string,int,string[],float[],double,double> emit){
        if(stream is null)return;
        var samples=MemoryMarshal.Cast<byte,short>(bytes.AsSpan());
        var f=new float[samples.Length];
        for(int i=0;i<f.Length;i++)f[i]=samples[i]*(1f/32768f);
        sent+=f.Length/(double)hz;
        stream.AcceptWaveform(hz,f);
        while(rec.IsReady(stream)){
            rec.Decode(stream);hops++;
            var r=rec.GetResult(stream);var res=r.Text.Trim();
            if(res!=text&&res.Length>0){text=res;emit(text,segment,r.Tokens??Array.Empty<string>(),r.Timestamps??Array.Empty<float>(),baseHop*.32,sent);}
            if(rec.IsEndpoint(stream)){
                rec.Reset(stream);text="";segment++;baseHop=hops;
            }
        }
    }
    public void Dispose(){stream?.Dispose();rec.Dispose();}
}
