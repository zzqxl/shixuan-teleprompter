using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;

namespace XuanVoice;

// List the active Windows recording endpoints without opening any audio stream.
// Endpoint IDs are machine-specific. Keep them local and expose only opaque keys.
internal static class CaptureDevices {
    internal sealed record Input(string deviceId, string label, bool isDefault, bool isCommunications);
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    private class DeviceEnumerator {}
    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IDevices {
        void EnumAudioEndpoints(int flow, uint state, out ICollection result);
        [PreserveSig] int GetDefaultAudioEndpoint(int flow,int role,out IEndpoint? device);
    }
    [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface ICollection {
        void GetCount(out uint count);
        void Item(uint index, out IEndpoint device);
    }
    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IEndpoint {
        void Activate(ref Guid iid,uint ctx,IntPtr parameters,out IntPtr obj);
        void OpenPropertyStore(uint mode,out IProperties properties);
        void GetId([MarshalAs(UnmanagedType.LPWStr)]out string id);
    }
    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IProperties {
        void GetCount(out uint count);
        void GetAt(uint index,out Key key);
        void GetValue(ref Key key,out Value value);
    }
    [StructLayout(LayoutKind.Sequential)]
    private struct Key { public Guid format; public uint id; }
    [StructLayout(LayoutKind.Explicit, Size=24)]
    private struct Value { [FieldOffset(0)]public ushort type; [FieldOffset(8)]public IntPtr str; }
    [DllImport("ole32.dll")]
    private static extern int PropVariantClear(ref Value value);
    private static void Release(object? item){
        if(item!=null && Marshal.IsComObject(item))Marshal.ReleaseComObject(item);
    }
    private static string? Name(IEndpoint e){
        e.OpenPropertyStore(0,out var bag);
        try{
            var key=new Key{format=new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"),id=14};
            bag.GetValue(ref key,out var v);
            try{return v.type==31 ? Marshal.PtrToStringUni(v.str)?.Trim():null;}
            finally{PropVariantClear(ref v);}
        }finally{Release(bag);}
    }
    public static List<Input> List(){
        var result=new List<Input>();
        var api=(IDevices)new DeviceEnumerator();
        try{
            string primary="",communications="";
            if(api.GetDefaultAudioEndpoint(1,0,out var def)>=0 && def!=null){
                try{def.GetId(out primary);}catch(COMException){}finally{Release(def);}
            }
            if(api.GetDefaultAudioEndpoint(1,2,out var comm)>=0 && comm!=null){
                try{comm.GetId(out communications);}catch(COMException){}finally{Release(comm);}
            }
            api.EnumAudioEndpoints(1,1,out var devices); // eCapture, DEVICE_STATE_ACTIVE
            try{
                devices.GetCount(out uint n);
                for(uint i=0;i<n;i++){
                    IEndpoint? endpoint=null;
                    try{
                        devices.Item(i,out endpoint);
                        endpoint.GetId(out string key);
                        var label=Name(endpoint);
                        if(string.IsNullOrWhiteSpace(label))continue;
                        var id="win:"+Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(key)))[..24];
                        result.Add(new Input(id,label,string.Equals(key,primary,StringComparison.OrdinalIgnoreCase),string.Equals(key,communications,StringComparison.OrdinalIgnoreCase)));
                    }catch(COMException){ /* Endpoint removed while enumerating. */ }
                    finally{Release(endpoint);}
                }
            }finally{Release(devices);}
        }finally{Release(api);}
        return result.OrderByDescending(x=>x.isDefault).ThenBy(x=>x.label,StringComparer.CurrentCultureIgnoreCase).ToList();
    }
}
