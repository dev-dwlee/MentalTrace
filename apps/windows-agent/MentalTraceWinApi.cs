using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace MentalTraceWinApi
{
    static class Native
    {
        public const int WM_INPUT = 0x00FF;
        public const uint RID_INPUT = 0x10000003;
        public const uint RIM_TYPEMOUSE = 0;
        public const uint RIM_TYPEKEYBOARD = 1;

        public const ushort HID_USAGE_PAGE_GENERIC = 0x01;
        public const ushort HID_USAGE_GENERIC_MOUSE = 0x02;
        public const ushort HID_USAGE_GENERIC_KEYBOARD = 0x06;

        public const uint RIDEV_REMOVE = 0x00000001;
        public const uint RIDEV_INPUTSINK = 0x00000100;

        public const ushort RI_KEY_BREAK = 0x0001;
        public const ushort VK_BACK = 0x08;

        public const ushort MOUSE_MOVE_ABSOLUTE = 0x0001;
        public const ushort RI_MOUSE_LEFT_BUTTON_DOWN = 0x0001;
        public const ushort RI_MOUSE_LEFT_BUTTON_UP = 0x0002;
        public const ushort RI_MOUSE_RIGHT_BUTTON_DOWN = 0x0004;
        public const ushort RI_MOUSE_RIGHT_BUTTON_UP = 0x0008;

        public const uint EVENT_SYSTEM_FOREGROUND = 0x0003;
        public const uint WINEVENT_OUTOFCONTEXT = 0x0000;
        public const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
        public const uint RIDI_DEVICENAME = 0x20000007;

        [StructLayout(LayoutKind.Sequential)]
        public struct LASTINPUTINFO
        {
            public uint cbSize;
            public uint dwTime;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct RAWINPUTDEVICE
        {
            public ushort usUsagePage;
            public ushort usUsage;
            public uint dwFlags;
            public IntPtr hwndTarget;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct RAWINPUTHEADER
        {
            public uint dwType;
            public uint dwSize;
            public IntPtr hDevice;
            public IntPtr wParam;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct RAWKEYBOARD
        {
            public ushort MakeCode;
            public ushort Flags;
            public ushort Reserved;
            public ushort VKey;
            public uint Message;
            public uint ExtraInformation;
        }

        [StructLayout(LayoutKind.Explicit)]
        public struct RAWMOUSE
        {
            [FieldOffset(0)] public ushort usFlags;
            [FieldOffset(4)] public uint ulButtons;
            [FieldOffset(4)] public ushort usButtonFlags;
            [FieldOffset(6)] public ushort usButtonData;
            [FieldOffset(8)] public uint ulRawButtons;
            [FieldOffset(12)] public int lLastX;
            [FieldOffset(16)] public int lLastY;
            [FieldOffset(20)] public uint ulExtraInformation;
        }

        public delegate void WinEventDelegate(
            IntPtr hWinEventHook, uint eventType, IntPtr hwnd,
            int idObject, int idChild, uint dwEventThread, uint dwmsEventTime);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool QueryPerformanceCounter(out long lpPerformanceCount);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool QueryPerformanceFrequency(out long lpFrequency);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool RegisterRawInputDevices(
            [MarshalAs(UnmanagedType.LPArray, SizeParamIndex = 1)] RAWINPUTDEVICE[] pRawInputDevices,
            uint uiNumDevices, uint cbSize);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern uint GetRawInputData(
            IntPtr hRawInput, uint uiCommand, IntPtr pData, ref uint pcbSize, uint cbSizeHeader);

        [DllImport("user32.dll")]
        public static extern IntPtr SetWinEventHook(
            uint eventMin, uint eventMax, IntPtr hmodWinEventProc,
            WinEventDelegate lpfnWinEventProc, uint idProcess, uint idThread, uint dwFlags);

        [DllImport("user32.dll")]
        public static extern bool UnhookWinEvent(IntPtr hWinEventHook);

        [DllImport("user32.dll")]
        public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern IntPtr OpenProcess(uint dwDesiredAccess, bool bInheritHandle, uint dwProcessId);

        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        public static extern bool QueryFullProcessImageName(IntPtr hProcess, uint dwFlags, StringBuilder lpExeName, ref uint lpdwSize);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool CloseHandle(IntPtr hObject);

        [DllImport("kernel32.dll", EntryPoint = "RtlZeroMemory", SetLastError = false)]
        public static extern void ZeroMemory(IntPtr dest, IntPtr size);

        [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        public static extern uint GetRawInputDeviceInfo(IntPtr hDevice, uint uiCommand, StringBuilder pData, ref uint pcbSize);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool GetLastInputInfo(ref LASTINPUTINFO plii);
    }

    sealed class KeyTimingEvent
    {
        public long Seq;
        public string TimeStr;
        public double HoldMs;
        public double IkiMs;
        public double FlightMs;
        public bool IsBackspace;
        public bool IsPause;
    }

    sealed class MouseSample
    {
        public string TimeStr;
        public double RelVel;
        public int Reversals;
        public double ClickHoldMs;
    }

    sealed class ActiveSessionResult
    {
        public string Timestamp;
        public int DurationSec;
        public int Trials;
        public double MeanRtMs;
        public double RtvSdMs;
        public double RtvCvPct;
        public double RtvIqrMs;
        public double MeanHoldMs;
        public int Omissions;
        public int Commissions;
        public double TimerResUs;
    }

    sealed class VaultSnapshotSummary
    {
        public string Id;
        public string Timestamp;
        public string Dose;
        public int Focus;
        public int Fatigue;
        public double SleepH;
        public double ActiveRtvMs;
        public double IkiMeanMs;
        public double IkiSdMs;
        public double HoldMeanMs;
        public double BackspacePct;
        public int WindowSwitches;
        public string Sha256Short;
        public string FileName;
    }

    sealed class TelemetryStore
    {
        public readonly object Sync = new object();
        public readonly long QpcFreq;
        public readonly double QpcResolutionUs;

        public bool PassiveRunning = false;
        public bool AutoPaused = false;
        public string AutoPauseReason = "";
        public string CaptureMode = "OFF";
        public DateTime? SessionStartedAt = null;

        // Ephemeral in-RAM down map ONLY (key=MakeCode, val=QPC down tick; removed immediately on keyUp)
        private readonly Dictionary<ushort, long> _downTicks = new Dictionary<ushort, long>();
        private long _lastKeyDownQpc = 0;
        private long _lastKeyUpQpc = 0;
        private long _eventSeq = 0;

        public long TotalKeys = 0;
        public long BackspaceCount = 0;
        public long PauseCount = 0;
        public long IdleMaskedCount = 0;
        public long OutlierFilteredCount = 0;
        public int WindowSwitchCount = 0;
        public int DeviceSwitchCount = 0;
        public string CurrentDeviceHash = "UNASSIGNED";
        public long RawBytesStored = 0; // Always strictly 0
        private readonly Dictionary<IntPtr, string> _deviceHashCache = new Dictionary<IntPtr, string>();

        public readonly List<double> HoldValues = new List<double>();
        public readonly List<double> IkiValues = new List<double>();
        public readonly List<double> FlightValues = new List<double>();
        public readonly List<KeyTimingEvent> RecentKeys = new List<KeyTimingEvent>();

        // Mouse relative kinematics (dx, dy only; zero absolute x, y)
        private long _lastMouseQpc = 0;
        private long _mouseBtnDownQpc = 0;
        private int _lastDxSign = 0;
        private int _lastDySign = 0;
        private double _bucketDist = 0;
        private double _bucketDtSec = 0;
        private int _bucketReversals = 0;
        private long _bucketStartQpc = 0;
        public long TotalMouseMoves = 0;
        public long TotalDirectionReversals = 0;
        public readonly List<double> ClickHoldValues = new List<double>();
        public readonly List<MouseSample> RecentMouse = new List<MouseSample>();

        // H1 Jitter measurement: QPC vs Environment.TickCount delta samples
        public readonly List<double> QpcIntervalJitterMs = new List<double>();
        public ActiveSessionResult LastActive = null;
        public readonly List<VaultSnapshotSummary> VaultHistory = new List<VaultSnapshotSummary>();

        // Sensitive process substrings for auto-pause guard (never stored, only matched in memory)
        private static readonly string[] SensitiveProcs = new[]
        {
            "1password", "keepass", "bitwarden", "lastpass", "dashlane",
            "touchen", "nprotect", "inisafe", "veraport", "ahnlab", "astx",
            "delfino", "vestcert", "magicline", "kakaopay", "bank"
        };

        public TelemetryStore()
        {
            Native.QueryPerformanceFrequency(out QpcFreq);
            QpcResolutionUs = QpcFreq > 0 ? (1000000.0 / QpcFreq) : 1.0;
        }

        private void TrackDeviceSwitch(IntPtr hDevice)
        {
            if (hDevice == IntPtr.Zero) return;
            string devHash;
            if (!_deviceHashCache.TryGetValue(hDevice, out devHash))
            {
                uint charCount = 0;
                Native.GetRawInputDeviceInfo(hDevice, Native.RIDI_DEVICENAME, null, ref charCount);
                string seedInput = "hdev:" + hDevice.ToInt64().ToString(CultureInfo.InvariantCulture);
                if (charCount > 0 && charCount <= 1024)
                {
                    var sbName = new StringBuilder((int)charCount + 2);
                    uint read = Native.GetRawInputDeviceInfo(hDevice, Native.RIDI_DEVICENAME, sbName, ref charCount);
                    if (read > 0 && sbName.Length > 0)
                    {
                        seedInput = sbName.ToString();
                    }
                    sbName.Clear();
                }
                using (var sha = SHA256.Create())
                {
                    byte[] digest = sha.ComputeHash(Encoding.UTF8.GetBytes(seedInput));
                    devHash = BitConverter.ToString(digest).Replace("-", "").ToLowerInvariant().Substring(0, 12);
                }
                _deviceHashCache[hDevice] = devHash;
            }
            if (CurrentDeviceHash != "UNASSIGNED" && CurrentDeviceHash != devHash)
            {
                DeviceSwitchCount++;
                _downTicks.Clear();
            }
            CurrentDeviceHash = devHash;
        }

        private static uint GetSystemIdleMs()
        {
            var lii = new Native.LASTINPUTINFO { cbSize = (uint)Marshal.SizeOf(typeof(Native.LASTINPUTINFO)) };
            if (Native.GetLastInputInfo(ref lii))
            {
                unchecked { return (uint)Environment.TickCount - lii.dwTime; }
            }
            return 0;
        }

        public void Reset()
        {
            lock (Sync)
            {
                _downTicks.Clear();
                _lastKeyDownQpc = 0;
                _lastKeyUpQpc = 0;
                _eventSeq = 0;
                TotalKeys = 0;
                BackspaceCount = 0;
                PauseCount = 0;
                IdleMaskedCount = 0;
                OutlierFilteredCount = 0;
                WindowSwitchCount = 0;
                DeviceSwitchCount = 0;
                CurrentDeviceHash = "UNASSIGNED";
                HoldValues.Clear();
                IkiValues.Clear();
                FlightValues.Clear();
                RecentKeys.Clear();
                _lastMouseQpc = 0;
                _mouseBtnDownQpc = 0;
                _bucketDist = 0;
                _bucketDtSec = 0;
                _bucketReversals = 0;
                _bucketStartQpc = 0;
                TotalMouseMoves = 0;
                TotalDirectionReversals = 0;
                ClickHoldValues.Clear();
                RecentMouse.Clear();
                SessionStartedAt = PassiveRunning ? (DateTime?)DateTime.Now : null;
            }
        }

        public void OnForegroundChanged(IntPtr hwnd)
        {
            uint pid;
            Native.GetWindowThreadProcessId(hwnd, out pid);
            bool isSensitive = false;

            if (pid != 0)
            {
                IntPtr hProc = Native.OpenProcess(Native.PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
                if (hProc != IntPtr.Zero)
                {
                    try
                    {
                        var sb = new StringBuilder(512);
                        uint sz = (uint)sb.Capacity;
                        if (Native.QueryFullProcessImageName(hProc, 0, sb, ref sz))
                        {
                            string exeLower = Path.GetFileNameWithoutExtension(sb.ToString()).ToLowerInvariant();
                            for (int i = 0; i < SensitiveProcs.Length; i++)
                            {
                                if (exeLower.Contains(SensitiveProcs[i]))
                                {
                                    isSensitive = true;
                                    break;
                                }
                            }
                            sb.Clear(); // discard immediately
                        }
                    }
                    finally
                    {
                        Native.CloseHandle(hProc);
                    }
                }
            }

            lock (Sync)
            {
                if (!PassiveRunning) return;
                AutoPaused = isSensitive;
                AutoPauseReason = isSensitive ? "민감 프로세스 감지 → Passive 자동 일시정지" : "";
                if (!isSensitive)
                {
                    WindowSwitchCount++;
                }
                else
                {
                    _downTicks.Clear();
                }
            }
        }

        public void ProcessKeyboard(Native.RAWKEYBOARD kb, IntPtr hDevice, long nowQpc)
        {
            lock (Sync)
            {
                if (!PassiveRunning || AutoPaused) return;
                TrackDeviceSwitch(hDevice);

                bool isUp = (kb.Flags & Native.RI_KEY_BREAK) != 0;
                ushort code = kb.MakeCode;
                bool isBack = (kb.VKey == Native.VK_BACK);

                if (!isUp)
                {
                    // Suppress OS auto-repeat when key is held down
                    if (_downTicks.ContainsKey(code)) return;
                    _downTicks[code] = nowQpc;
                    TotalKeys++;
                    if (isBack) BackspaceCount++;

                    double ikiMs = 0;
                    double flightMs = 0;
                    bool isPause = false;

                    if (_lastKeyDownQpc > 0)
                    {
                        ikiMs = (nowQpc - _lastKeyDownQpc) * 1000.0 / QpcFreq;
                        uint idleMs = GetSystemIdleMs();
                        if (ikiMs > 15000.0 || idleMs >= 15000)
                        {
                            IdleMaskedCount++;
                        }
                        else if (ikiMs >= 1500.0)
                        {
                            PauseCount++;
                            isPause = true;
                        }
                        if (ikiMs >= 20.0 && ikiMs <= 5000.0)
                        {
                            IkiValues.Add(ikiMs);
                            if (IkiValues.Count > 2000) IkiValues.RemoveAt(0);
                        }
                    }
                    if (_lastKeyUpQpc > 0)
                    {
                        flightMs = (nowQpc - _lastKeyUpQpc) * 1000.0 / QpcFreq;
                        if (flightMs >= -300.0 && flightMs <= 5000.0)
                        {
                            FlightValues.Add(flightMs);
                            if (FlightValues.Count > 2000) FlightValues.RemoveAt(0);
                        }
                    }
                    _lastKeyDownQpc = nowQpc;

                    _eventSeq++;
                    RecentKeys.Add(new KeyTimingEvent
                    {
                        Seq = _eventSeq,
                        TimeStr = DateTime.Now.ToString("HH:mm:ss.fff"),
                        HoldMs = 0, // updated on keyUp
                        IkiMs = Math.Round(Math.Min(ikiMs, 5000.0), 1),
                        FlightMs = Math.Round(Math.Max(-300.0, Math.Min(flightMs, 5000.0)), 1),
                        IsBackspace = isBack,
                        IsPause = isPause
                    });
                    if (RecentKeys.Count > 80) RecentKeys.RemoveAt(0);
                }
                else
                {
                    long downTick;
                    if (_downTicks.TryGetValue(code, out downTick))
                    {
                        _downTicks.Remove(code); // discard MakeCode immediately
                        double holdMs = (nowQpc - downTick) * 1000.0 / QpcFreq;
                        _lastKeyUpQpc = nowQpc;

                        if (holdMs > 0.0 && holdMs < 15.0)
                        {
                            OutlierFilteredCount++;
                        }
                        else if (holdMs >= 15.0 && holdMs <= 2000.0)
                        {
                            HoldValues.Add(holdMs);
                            if (HoldValues.Count > 2000) HoldValues.RemoveAt(0);
                            if (RecentKeys.Count > 0)
                            {
                                // Attach hold time to most recent event missing holdMs
                                for (int i = RecentKeys.Count - 1; i >= Math.Max(0, RecentKeys.Count - 4); i--)
                                {
                                    if (RecentKeys[i].HoldMs == 0)
                                    {
                                        RecentKeys[i].HoldMs = Math.Round(holdMs, 1);
                                        break;
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        public void ProcessMouse(Native.RAWMOUSE m, IntPtr hDevice, long nowQpc)
        {
            lock (Sync)
            {
                if (!PassiveRunning || AutoPaused) return;
                TrackDeviceSwitch(hDevice);

                // Click hold time
                if ((m.usButtonFlags & Native.RI_MOUSE_LEFT_BUTTON_DOWN) != 0)
                {
                    _mouseBtnDownQpc = nowQpc;
                }
                else if ((m.usButtonFlags & Native.RI_MOUSE_LEFT_BUTTON_UP) != 0 && _mouseBtnDownQpc > 0)
                {
                    double ch = (nowQpc - _mouseBtnDownQpc) * 1000.0 / QpcFreq;
                    _mouseBtnDownQpc = 0;
                    if (ch >= 10.0 && ch <= 2000.0)
                    {
                        ClickHoldValues.Add(ch);
                        if (ClickHoldValues.Count > 500) ClickHoldValues.RemoveAt(0);
                    }
                }

                // Relative dx, dy movement ONLY (ignore absolute pointer devices)
                if ((m.usFlags & Native.MOUSE_MOVE_ABSOLUTE) == 0 && (m.lLastX != 0 || m.lLastY != 0))
                {
                    TotalMouseMoves++;
                    double dist = Math.Sqrt((double)m.lLastX * m.lLastX + (double)m.lLastY * m.lLastY);
                    int sx = Math.Sign(m.lLastX);
                    int sy = Math.Sign(m.lLastY);
                    if ((sx != 0 && _lastDxSign != 0 && sx != _lastDxSign) ||
                        (sy != 0 && _lastDySign != 0 && sy != _lastDySign))
                    {
                        _bucketReversals++;
                        TotalDirectionReversals++;
                    }
                    if (sx != 0) _lastDxSign = sx;
                    if (sy != 0) _lastDySign = sy;

                    if (_lastMouseQpc > 0)
                    {
                        double dt = (nowQpc - _lastMouseQpc) / (double)QpcFreq;
                        if (dt > 0.0001 && dt < 0.5)
                        {
                            _bucketDist += dist;
                            _bucketDtSec += dt;
                        }
                    }
                    _lastMouseQpc = nowQpc;

                    if (_bucketStartQpc == 0) _bucketStartQpc = nowQpc;
                    double bucketAge = (nowQpc - _bucketStartQpc) / (double)QpcFreq;
                    if (bucketAge >= 0.4)
                    {
                        double vel = _bucketDtSec > 0.005 ? (_bucketDist / _bucketDtSec) : 0;
                        RecentMouse.Add(new MouseSample
                        {
                            TimeStr = DateTime.Now.ToString("HH:mm:ss"),
                            RelVel = Math.Round(Math.Min(vel, 8000.0), 1),
                            Reversals = _bucketReversals,
                            ClickHoldMs = ClickHoldValues.Count > 0 ? Math.Round(ClickHoldValues[ClickHoldValues.Count - 1], 1) : 0
                        });
                        if (RecentMouse.Count > 50) RecentMouse.RemoveAt(0);
                        _bucketDist = 0;
                        _bucketDtSec = 0;
                        _bucketReversals = 0;
                        _bucketStartQpc = nowQpc;
                    }
                }
            }
        }

        public static void CalcStats(List<double> vals, out double mean, out double sd, out double cv, out double iqr)
        {
            mean = 0; sd = 0; cv = 0; iqr = 0;
            if (vals == null || vals.Count == 0) return;
            mean = vals.Average();
            if (vals.Count > 1)
            {
                double sumSq = 0;
                for (int i = 0; i < vals.Count; i++)
                {
                    double d = vals[i] - mean;
                    sumSq += d * d;
                }
                sd = Math.Sqrt(sumSq / (vals.Count - 1));
                cv = mean > 0.001 ? (sd / mean * 100.0) : 0;
            }
            var sorted = vals.OrderBy(v => v).ToList();
            double q1 = Percentile(sorted, 25);
            double q3 = Percentile(sorted, 75);
            iqr = Math.Max(0, q3 - q1);
        }

        private static double Percentile(List<double> sorted, double p)
        {
            if (sorted.Count == 0) return 0;
            if (sorted.Count == 1) return sorted[0];
            double idx = (p / 100.0) * (sorted.Count - 1);
            int lo = (int)Math.Floor(idx);
            int hi = (int)Math.Ceiling(idx);
            if (lo == hi) return sorted[lo];
            return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
        }

        public int[] BuildIkiHistogram()
        {
            // 10 bins: 0-80, 80-120, 120-160, 160-200, 200-260, 260-350, 350-500, 500-800, 800-1500, >1500ms
            int[] bins = new int[10];
            double[] edges = new double[] { 80, 120, 160, 200, 260, 350, 500, 800, 1500 };
            for (int i = 0; i < IkiValues.Count; i++)
            {
                double v = IkiValues[i];
                int b = 9;
                for (int j = 0; j < edges.Length; j++)
                {
                    if (v < edges[j]) { b = j; break; }
                }
                bins[b]++;
            }
            return bins;
        }

        public string ToJsonState()
        {
            var inv = CultureInfo.InvariantCulture;
            lock (Sync)
            {
                double holdMean, holdSd, holdCv, holdIqr;
                double ikiMean, ikiSd, ikiCv, ikiIqr;
                double clickMean, clickSd, clickCv, clickIqr;
                CalcStats(HoldValues, out holdMean, out holdSd, out holdCv, out holdIqr);
                CalcStats(IkiValues, out ikiMean, out ikiSd, out ikiCv, out ikiIqr);
                CalcStats(ClickHoldValues, out clickMean, out clickSd, out clickCv, out clickIqr);

                double bsPct = TotalKeys > 0 ? (BackspaceCount * 100.0 / TotalKeys) : 0;
                double kbMouseRatio = TotalKeys / (double)Math.Max(1L, TotalMouseMoves);
                var ikiSorted = IkiValues.OrderBy(v => v).ToList();
                double ikiMedian = Percentile(ikiSorted, 50);
                int[] hist = BuildIkiHistogram();

                var sb = new StringBuilder(8192);
                sb.Append("{");
                sb.AppendFormat(inv, "\"passiveRunning\":{0},", PassiveRunning ? "true" : "false");
                sb.AppendFormat(inv, "\"autoPaused\":{0},", AutoPaused ? "true" : "false");
                sb.AppendFormat(inv, "\"autoPauseReason\":\"{0}\",", Esc(AutoPauseReason));
                sb.AppendFormat(inv, "\"captureMode\":\"{0}\",", Esc(CaptureMode));
                sb.AppendFormat(inv, "\"qpcFreq\":{0},", QpcFreq);
                sb.AppendFormat(inv, "\"qpcResUs\":{0:F3},", QpcResolutionUs);
                sb.AppendFormat(inv, "\"rawBytesStored\":{0},", RawBytesStored);
                sb.AppendFormat(inv, "\"totalKeys\":{0},", TotalKeys);
                sb.AppendFormat(inv, "\"backspaceCount\":{0},", BackspaceCount);
                sb.AppendFormat(inv, "\"backspacePct\":{0:F1},", bsPct);
                sb.AppendFormat(inv, "\"pauseCount\":{0},", PauseCount);
                sb.AppendFormat(inv, "\"idleMaskedCount\":{0},", IdleMaskedCount);
                sb.AppendFormat(inv, "\"outlierFilteredCount\":{0},", OutlierFilteredCount);
                sb.AppendFormat(inv, "\"windowSwitches\":{0},", WindowSwitchCount);
                sb.AppendFormat(inv, "\"deviceHash\":\"{0}\",", Esc(CurrentDeviceHash));
                sb.AppendFormat(inv, "\"deviceSwitches\":{0},", DeviceSwitchCount);
                sb.AppendFormat(inv, "\"kbMouseRatio\":{0:F2},", kbMouseRatio);
                sb.AppendFormat(inv, "\"holdMean\":{0:F1},\"holdSd\":{1:F1},\"holdIqr\":{2:F1},", holdMean, holdSd, holdIqr);
                sb.AppendFormat(inv, "\"ikiMean\":{0:F1},\"ikiMedian\":{1:F1},\"ikiSd\":{2:F1},\"ikiCv\":{3:F1},\"ikiIqr\":{4:F1},", ikiMean, ikiMedian, ikiSd, ikiCv, ikiIqr);
                sb.AppendFormat(inv, "\"totalMouseMoves\":{0},\"totalReversals\":{1},\"clickHoldMean\":{2:F1},", TotalMouseMoves, TotalDirectionReversals, clickMean);

                // IKI histogram
                sb.Append("\"ikiHist\":[");
                for (int i = 0; i < hist.Length; i++)
                {
                    if (i > 0) sb.Append(",");
                    sb.Append(hist[i]);
                }
                sb.Append("],");

                // Recent keys (ZERO character, ZERO VKey)
                sb.Append("\"recentKeys\":[");
                for (int i = 0; i < RecentKeys.Count; i++)
                {
                    var k = RecentKeys[i];
                    if (i > 0) sb.Append(",");
                    sb.AppendFormat(inv,
                        "{{\"seq\":{0},\"t\":\"{1}\",\"hold\":{2:F1},\"iki\":{3:F1},\"flight\":{4:F1},\"bs\":{5},\"pause\":{6},\"rawChar\":null}}",
                        k.Seq, Esc(k.TimeStr), k.HoldMs, k.IkiMs, k.FlightMs,
                        k.IsBackspace ? "true" : "false", k.IsPause ? "true" : "false");
                }
                sb.Append("],");

                // Recent mouse relative velocity samples
                sb.Append("\"recentMouse\":[");
                for (int i = 0; i < RecentMouse.Count; i++)
                {
                    var ms = RecentMouse[i];
                    if (i > 0) sb.Append(",");
                    sb.AppendFormat(inv,
                        "{{\"t\":\"{0}\",\"vel\":{1:F1},\"rev\":{2},\"ch\":{3:F1}}}",
                        Esc(ms.TimeStr), ms.RelVel, ms.Reversals, ms.ClickHoldMs);
                }
                sb.Append("],");

                // Last Active test
                if (LastActive != null)
                {
                    sb.AppendFormat(inv,
                        "\"lastActive\":{{\"ts\":\"{0}\",\"dur\":{1},\"trials\":{2},\"meanRt\":{3:F1},\"rtvSd\":{4:F1},\"rtvCv\":{5:F1},\"rtvIqr\":{6:F1},\"hold\":{7:F1},\"om\":{8},\"com\":{9}}},",
                        Esc(LastActive.Timestamp), LastActive.DurationSec, LastActive.Trials,
                        LastActive.MeanRtMs, LastActive.RtvSdMs, LastActive.RtvCvPct, LastActive.RtvIqrMs,
                        LastActive.MeanHoldMs, LastActive.Omissions, LastActive.Commissions);
                }
                else
                {
                    sb.Append("\"lastActive\":null,");
                }

                // Encrypted Vault History (Summary metadata only)
                sb.Append("\"vaultHistory\":[");
                for (int i = 0; i < VaultHistory.Count; i++)
                {
                    var v = VaultHistory[i];
                    if (i > 0) sb.Append(",");
                    sb.AppendFormat(inv,
                        "{{\"id\":\"{0}\",\"ts\":\"{1}\",\"dose\":\"{2}\",\"focus\":{3},\"fatigue\":{4},\"sleep\":{5:F1},\"activeRtv\":{6:F1},\"ikiMean\":{7:F1},\"ikiSd\":{8:F1},\"holdMean\":{9:F1},\"bsPct\":{10:F1},\"sw\":{11},\"hash\":\"{12}\",\"file\":\"{13}\"}}",
                        Esc(v.Id), Esc(v.Timestamp), Esc(v.Dose), v.Focus, v.Fatigue, v.SleepH,
                        v.ActiveRtvMs, v.IkiMeanMs, v.IkiSdMs, v.HoldMeanMs, v.BackspacePct,
                        v.WindowSwitches, Esc(v.Sha256Short), Esc(v.FileName));
                }
                sb.Append("]}");
                return sb.ToString();
            }
        }

        public static string Esc(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            return s.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", "").Replace("\n", " ");
        }
    }

    sealed class LocalDpapiVault
    {
        public readonly string VaultDir;
        private readonly string KeyPath;

        public LocalDpapiVault(string baseDir)
        {
            VaultDir = Path.Combine(baseDir, "local_vault");
            Directory.CreateDirectory(VaultDir);
            KeyPath = Path.Combine(VaultDir, "dpapi_master.key");
        }

        private byte[] GetOrCreateMasterKey()
        {
            if (File.Exists(KeyPath))
            {
                byte[] protectedBytes = File.ReadAllBytes(KeyPath);
                return ProtectedData.Unprotect(protectedBytes, null, DataProtectionScope.CurrentUser);
            }
            byte[] rawKey = new byte[64]; // 32B AES-256 + 32B HMAC-SHA256
            using (var rng = RandomNumberGenerator.Create()) rng.GetBytes(rawKey);
            byte[] encKey = ProtectedData.Protect(rawKey, null, DataProtectionScope.CurrentUser);
            File.WriteAllBytes(KeyPath, encKey);
            return rawKey;
        }

        public Tuple<string, string> SaveEncryptedWindowSummary(string plainSummaryJson)
        {
            Directory.CreateDirectory(VaultDir);
            byte[] master = GetOrCreateMasterKey();
            byte[] aesKey = new byte[32];
            byte[] hmacKey = new byte[32];
            Buffer.BlockCopy(master, 0, aesKey, 0, 32);
            Buffer.BlockCopy(master, 32, hmacKey, 0, 32);

            byte[] plainBytes = Encoding.UTF8.GetBytes(plainSummaryJson);
            string sha256Hex;
            using (var sha = SHA256.Create())
            {
                sha256Hex = BitConverter.ToString(sha.ComputeHash(plainBytes)).Replace("-", "").ToLowerInvariant();
            }

            byte[] iv = new byte[16];
            using (var rng = RandomNumberGenerator.Create()) rng.GetBytes(iv);

            byte[] cipherBytes;
            using (var aes = Aes.Create())
            {
                aes.KeySize = 256;
                aes.Mode = CipherMode.CBC;
                aes.Padding = PaddingMode.PKCS7;
                aes.Key = aesKey;
                aes.IV = iv;
                using (var ms = new MemoryStream())
                using (var cs = new CryptoStream(ms, aes.CreateEncryptor(), CryptoStreamMode.Write))
                {
                    cs.Write(plainBytes, 0, plainBytes.Length);
                    cs.FlushFinalBlock();
                    cipherBytes = ms.ToArray();
                }
            }

            // Encrypt-then-MAC (HMAC-SHA256 over IV + Ciphertext)
            byte[] mac;
            using (var hmac = new HMACSHA256(hmacKey))
            {
                byte[] ivPlusCipher = new byte[iv.Length + cipherBytes.Length];
                Buffer.BlockCopy(iv, 0, ivPlusCipher, 0, iv.Length);
                Buffer.BlockCopy(cipherBytes, 0, ivPlusCipher, iv.Length, cipherBytes.Length);
                mac = hmac.ComputeHash(ivPlusCipher);
            }

            // Zeroize key material in RAM
            Array.Clear(master, 0, master.Length);
            Array.Clear(aesKey, 0, aesKey.Length);
            Array.Clear(hmacKey, 0, hmacKey.Length);

            string fileName = "MT_Summary_" + DateTime.Now.ToString("yyyyMMdd_HHmmss") + ".mtenc";
            string fullPath = Path.Combine(VaultDir, fileName);
            using (var fs = new FileStream(fullPath, FileMode.Create, FileAccess.Write))
            {
                // Format: [4B magic "MT25"][16B IV][32B HMAC-SHA256][Ciphertext]
                byte[] magic = Encoding.ASCII.GetBytes("MT25");
                fs.Write(magic, 0, 4);
                fs.Write(iv, 0, iv.Length);
                fs.Write(mac, 0, mac.Length);
                fs.Write(cipherBytes, 0, cipherBytes.Length);
            }

            return Tuple.Create(fileName, sha256Hex);
        }

        public int WipeVaultCryptoShred()
        {
            int count = 0;
            if (!Directory.Exists(VaultDir)) return 0;
            foreach (var f in Directory.GetFiles(VaultDir))
            {
                try
                {
                    long len = new FileInfo(f).Length;
                    if (len > 0 && len < 10000000)
                    {
                        byte[] zeros = new byte[len];
                        File.WriteAllBytes(f, zeros);
                    }
                    File.Delete(f);
                    count++;
                }
                catch { }
            }
            return count;
        }
    }

    sealed class ControlForm : Form
    {
        private readonly TelemetryStore _store;
        private readonly LocalDpapiVault _vault;
        private readonly string _baseDir;
        private HttpListener _listener;
        private Thread _httpThread;
        private IntPtr _winEventHook = IntPtr.Zero;
        private Native.WinEventDelegate _winEventProc;
        private int _port = 18420;
        private volatile bool _running = true;

        private Label _lblStatus;
        private Label _lblStats;
        private Button _btnOpen;
        private Button _btnToggle;
        private Button _btnExit;
        private System.Windows.Forms.Timer _uiTimer;
        private NotifyIcon _trayIcon;
        private Icon _trayAppIcon;
        private ToolStripMenuItem _menuToggle;
        private bool _allowExit = false;
        private bool _shownTrayTip = false;

        public ControlForm(bool autoLaunchBrowser)
        {
            _baseDir = AppDomain.CurrentDomain.BaseDirectory;
            _store = new TelemetryStore();
            _vault = new LocalDpapiVault(_baseDir);

            this.Text = "MentalTrace Win32 API Agent (원문 0 Byte)";
            this.Size = new Size(440, 210);
            this.FormBorderStyle = FormBorderStyle.FixedDialog;
            this.MaximizeBox = false;
            this.StartPosition = FormStartPosition.CenterScreen;
            this.BackColor = Color.White;

            var lblTitle = new Label
            {
                Text = "MentalTrace · Win32 API 실시간 측정 에이전트",
                Font = new Font("Malgun Gothic", 11.5f, FontStyle.Bold),
                ForeColor = Color.FromArgb(59, 82, 212),
                Location = new Point(18, 14),
                AutoSize = true
            };

            _lblStatus = new Label
            {
                Text = "대시보드 준비 중...",
                Font = new Font("Malgun Gothic", 9.2f, FontStyle.Bold),
                ForeColor = Color.FromArgb(15, 23, 42),
                Location = new Point(18, 46),
                Size = new Size(390, 22)
            };

            _lblStats = new Label
            {
                Text = "Passive 측정: OFF (기본값) · 저장 원문: 0 Byte",
                Font = new Font("Malgun Gothic", 9f),
                ForeColor = Color.FromArgb(71, 85, 105),
                Location = new Point(18, 72),
                Size = new Size(390, 24)
            };

            _btnOpen = new Button
            {
                Text = "실시간 대시보드 열기",
                Location = new Point(18, 112),
                Size = new Size(155, 38),
                BackColor = Color.FromArgb(59, 82, 212),
                ForeColor = Color.White,
                FlatStyle = FlatStyle.Flat,
                Font = new Font("Malgun Gothic", 9.2f, FontStyle.Bold)
            };
            _btnOpen.FlatAppearance.BorderSize = 0;
            _btnOpen.Click += (s, e) => OpenDashboard();

            _btnToggle = new Button
            {
                Text = "Passive 시작 (Opt-in)",
                Location = new Point(182, 112),
                Size = new Size(140, 38),
                BackColor = Color.FromArgb(238, 242, 255),
                ForeColor = Color.FromArgb(59, 82, 212),
                FlatStyle = FlatStyle.Flat,
                Font = new Font("Malgun Gothic", 9f, FontStyle.Bold)
            };
            _btnToggle.Click += (s, e) =>
            {
                if (_store.PassiveRunning) StopPassiveCapture();
                else StartPassiveCapture(true);
            };

            _btnExit = new Button
            {
                Text = "완전 종료",
                Location = new Point(330, 112),
                Size = new Size(80, 38),
                BackColor = Color.FromArgb(255, 241, 242),
                ForeColor = Color.FromArgb(225, 29, 72),
                FlatStyle = FlatStyle.Flat,
                Font = new Font("Malgun Gothic", 9f, FontStyle.Bold)
            };
            _btnExit.Click += (s, e) => { _allowExit = true; this.Close(); };

            this.Controls.AddRange(new Control[] { lblTitle, _lblStatus, _lblStats, _btnOpen, _btnToggle, _btnExit });

            SetupSystemTray();
            StartHttpServer();

            _winEventProc = new Native.WinEventDelegate((h, ev, hwnd, idObj, idChild, th, tm) =>
            {
                _store.OnForegroundChanged(hwnd);
            });
            _winEventHook = Native.SetWinEventHook(
                Native.EVENT_SYSTEM_FOREGROUND, Native.EVENT_SYSTEM_FOREGROUND,
                IntPtr.Zero, _winEventProc, 0, 0, Native.WINEVENT_OUTOFCONTEXT);

            _uiTimer = new System.Windows.Forms.Timer { Interval = 400 };
            _uiTimer.Tick += (s, e) => UpdateTrayLabels();
            _uiTimer.Start();

            this.FormClosing += (s, e) =>
            {
                if (!_allowExit && e.CloseReason == CloseReason.UserClosing)
                {
                    e.Cancel = true;
                    this.Hide();
                    if (!_shownTrayTip && _trayIcon != null)
                    {
                        _shownTrayTip = true;
                        _trayIcon.ShowBalloonTip(2500, "MentalTrace 트레이 상주 중",
                            "시스템 트레이에서 실행 중입니다. 완전히 끝내려면 트레이 아이콘을 우클릭하세요.",
                            ToolTipIcon.Info);
                    }
                    return;
                }
                Cleanup();
            };

            if (autoLaunchBrowser)
            {
                this.Shown += (s, e) => OpenDashboard();
            }
        }

        private void SetupSystemTray()
        {
            using (var bmp = new Bitmap(16, 16))
            using (var g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
                using (var bg = new SolidBrush(Color.FromArgb(59, 82, 212)))
                    g.FillEllipse(bg, 0, 0, 15, 15);
                using (var pen = new Pen(Color.FromArgb(127, 229, 255), 2f))
                    g.DrawLines(pen, new[] { new Point(2, 9), new Point(5, 9), new Point(7, 4), new Point(9, 12), new Point(11, 8), new Point(14, 8) });
                _trayAppIcon = Icon.FromHandle(bmp.GetHicon());
                this.Icon = _trayAppIcon;
            }

            var menu = new ContextMenuStrip();
            var mOpen = new ToolStripMenuItem("실시간 대시보드 열기");
            mOpen.Font = new Font(menu.Font, FontStyle.Bold);
            mOpen.Click += (s, e) => OpenDashboard();

            _menuToggle = new ToolStripMenuItem("Passive 측정 시작 (Opt-in)");
            _menuToggle.Click += (s, e) =>
            {
                if (_store.PassiveRunning) StopPassiveCapture();
                else StartPassiveCapture(true);
            };

            var mShow = new ToolStripMenuItem("에이전트 창 보이기");
            mShow.Click += (s, e) =>
            {
                this.Show();
                this.WindowState = FormWindowState.Normal;
                this.Activate();
            };

            var mExit = new ToolStripMenuItem("완전 종료");
            mExit.Click += (s, e) => { _allowExit = true; this.Close(); };

            menu.Items.Add(mOpen);
            menu.Items.Add(_menuToggle);
            menu.Items.Add(mShow);
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add(mExit);

            _trayIcon = new NotifyIcon
            {
                Icon = _trayAppIcon,
                Text = "MentalTrace · Win32 API Agent (원문 0 Byte)",
                ContextMenuStrip = menu,
                Visible = true
            };
            _trayIcon.DoubleClick += (s, e) => OpenDashboard();
        }

        private void UpdateTrayLabels()
        {
            lock (_store.Sync)
            {
                _lblStatus.Text = string.Format("로컬 서버 실행 중: http://127.0.0.1:{0}/ (QPC {1:F2} μs)", _port, _store.QpcResolutionUs);
                if (_store.PassiveRunning)
                {
                    _lblStats.Text = _store.AutoPaused
                        ? "⚠ " + _store.AutoPauseReason
                        : string.Format("● 측정 중 ({0}) · 키 {1}회 · 창전환 {2}회 · 원문 0 Byte",
                            _store.CaptureMode, _store.TotalKeys, _store.WindowSwitchCount);
                    _lblStats.ForeColor = _store.AutoPaused ? Color.FromArgb(225, 29, 72) : Color.FromArgb(3, 105, 161);
                    _btnToggle.Text = "Passive 중지";
                    if (_menuToggle != null) _menuToggle.Text = "Passive 측정 중지";
                }
                else
                {
                    _lblStats.Text = "Passive 측정: OFF (기본값) · 저장 원문: 0 Byte";
                    _lblStats.ForeColor = Color.FromArgb(71, 85, 105);
                    _btnToggle.Text = "Passive 시작 (Opt-in)";
                    if (_menuToggle != null) _menuToggle.Text = "Passive 측정 시작 (Opt-in)";
                }
            }
        }

        public void StartPassiveCapture(bool systemWide)
        {
            if (this.InvokeRequired) { this.Invoke(new Action(() => StartPassiveCapture(systemWide))); return; }
            var rid = new Native.RAWINPUTDEVICE[2];
            uint flags = systemWide ? Native.RIDEV_INPUTSINK : 0u;
            rid[0] = new Native.RAWINPUTDEVICE
            {
                usUsagePage = Native.HID_USAGE_PAGE_GENERIC,
                usUsage = Native.HID_USAGE_GENERIC_KEYBOARD,
                dwFlags = flags,
                hwndTarget = this.Handle
            };
            rid[1] = new Native.RAWINPUTDEVICE
            {
                usUsagePage = Native.HID_USAGE_PAGE_GENERIC,
                usUsage = Native.HID_USAGE_GENERIC_MOUSE,
                dwFlags = flags,
                hwndTarget = this.Handle
            };
            bool ok = Native.RegisterRawInputDevices(rid, 2, (uint)Marshal.SizeOf(typeof(Native.RAWINPUTDEVICE)));
            lock (_store.Sync)
            {
                _store.PassiveRunning = ok;
                _store.AutoPaused = false;
                _store.AutoPauseReason = "";
                _store.CaptureMode = ok ? (systemWide ? "Win32 Raw Input 전역(Opt-in)" : "창 포커스 한정") : "등록 실패";
                if (ok && _store.SessionStartedAt == null) _store.SessionStartedAt = DateTime.Now;
            }
        }

        public void StopPassiveCapture()
        {
            if (this.InvokeRequired) { this.Invoke(new Action(StopPassiveCapture)); return; }
            var rid = new Native.RAWINPUTDEVICE[2];
            rid[0] = new Native.RAWINPUTDEVICE
            {
                usUsagePage = Native.HID_USAGE_PAGE_GENERIC,
                usUsage = Native.HID_USAGE_GENERIC_KEYBOARD,
                dwFlags = Native.RIDEV_REMOVE,
                hwndTarget = IntPtr.Zero
            };
            rid[1] = new Native.RAWINPUTDEVICE
            {
                usUsagePage = Native.HID_USAGE_PAGE_GENERIC,
                usUsage = Native.HID_USAGE_GENERIC_MOUSE,
                dwFlags = Native.RIDEV_REMOVE,
                hwndTarget = IntPtr.Zero
            };
            Native.RegisterRawInputDevices(rid, 2, (uint)Marshal.SizeOf(typeof(Native.RAWINPUTDEVICE)));
            lock (_store.Sync)
            {
                _store.PassiveRunning = false;
                _store.AutoPaused = false;
                _store.AutoPauseReason = "";
                _store.CaptureMode = "OFF";
            }
        }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == Native.WM_INPUT)
            {
                long nowQpc;
                Native.QueryPerformanceCounter(out nowQpc);
                HandleWmInput(m.LParam, nowQpc);
            }
            base.WndProc(ref m);
        }

        private void HandleWmInput(IntPtr hRawInput, long nowQpc)
        {
            uint dwSize = 0;
            uint hdrSize = (uint)Marshal.SizeOf(typeof(Native.RAWINPUTHEADER));
            Native.GetRawInputData(hRawInput, Native.RID_INPUT, IntPtr.Zero, ref dwSize, hdrSize);
            if (dwSize == 0 || dwSize > 4096) return;

            IntPtr buf = Marshal.AllocHGlobal((int)dwSize);
            try
            {
                if (Native.GetRawInputData(hRawInput, Native.RID_INPUT, buf, ref dwSize, hdrSize) == dwSize)
                {
                    var hdr = (Native.RAWINPUTHEADER)Marshal.PtrToStructure(buf, typeof(Native.RAWINPUTHEADER));
                    IntPtr dataPtr = IntPtr.Add(buf, (int)hdrSize);
                    if (hdr.dwType == Native.RIM_TYPEKEYBOARD)
                    {
                        var kb = (Native.RAWKEYBOARD)Marshal.PtrToStructure(dataPtr, typeof(Native.RAWKEYBOARD));
                        _store.ProcessKeyboard(kb, hdr.hDevice, nowQpc);
                    }
                    else if (hdr.dwType == Native.RIM_TYPEMOUSE)
                    {
                        var ms = (Native.RAWMOUSE)Marshal.PtrToStructure(dataPtr, typeof(Native.RAWMOUSE));
                        _store.ProcessMouse(ms, hdr.hDevice, nowQpc);
                    }
                }
            }
            finally
            {
                // Immediately zeroize unmanaged raw input buffer before freeing (0 Byte Guarantee)
                Native.ZeroMemory(buf, (IntPtr)dwSize);
                Marshal.FreeHGlobal(buf);
            }
        }

        private void OpenDashboard()
        {
            try { Process.Start(string.Format("http://127.0.0.1:{0}/", _port)); } catch { }
        }

        private void StartHttpServer()
        {
            for (int p = 18420; p <= 18430; p++)
            {
                try
                {
                    var l = new HttpListener();
                    l.Prefixes.Add(string.Format("http://127.0.0.1:{0}/", p));
                    l.Start();
                    _listener = l;
                    _port = p;
                    break;
                }
                catch { }
            }
            if (_listener == null) throw new Exception("로컬 포트(18420~18430)를 열 수 없습니다.");

            _httpThread = new Thread(HttpLoop) { IsBackground = true };
            _httpThread.Start();
        }

        private void HttpLoop()
        {
            while (_running && _listener != null && _listener.IsListening)
            {
                try
                {
                    var ctx = _listener.GetContext();
                    ThreadPool.QueueUserWorkItem(_ => HandleHttp(ctx));
                }
                catch { break; }
            }
        }

        private void HandleHttp(HttpListenerContext ctx)
        {
            var req = ctx.Request;
            var res = ctx.Response;
            res.Headers.Add("Cache-Control", "no-store");

            try
            {
                string p = req.Url.AbsolutePath;
                if (p == "/" || p == "/index.html")
                {
                    string dashPath = Path.Combine(_baseDir, "dashboard.html");
                    byte[] bytes = File.ReadAllBytes(dashPath);
                    res.ContentType = "text/html; charset=utf-8";
                    res.ContentLength64 = bytes.Length;
                    res.OutputStream.Write(bytes, 0, bytes.Length);
                }
                else if (p == "/api/state")
                {
                    WriteJson(res, _store.ToJsonState());
                }
                else if (p == "/api/passive/start" && req.HttpMethod == "POST")
                {
                    StartPassiveCapture(true);
                    WriteJson(res, "{\"ok\":true,\"status\":\"started\"}");
                }
                else if (p == "/api/passive/stop" && req.HttpMethod == "POST")
                {
                    StopPassiveCapture();
                    WriteJson(res, "{\"ok\":true,\"status\":\"stopped\"}");
                }
                else if (p == "/api/passive/reset" && req.HttpMethod == "POST")
                {
                    _store.Reset();
                    WriteJson(res, "{\"ok\":true}");
                }
                else if (p == "/api/active/save" && req.HttpMethod == "POST")
                {
                    string body = new StreamReader(req.InputStream, Encoding.UTF8).ReadToEnd();
                    var kv = ParseFlatJson(body);
                    var inv = CultureInfo.InvariantCulture;
                    lock (_store.Sync)
                    {
                        _store.LastActive = new ActiveSessionResult
                        {
                            Timestamp = DateTime.Now.ToString("HH:mm:ss"),
                            DurationSec = (int)GetD(kv, "dur", 15),
                            Trials = (int)GetD(kv, "trials", 0),
                            MeanRtMs = GetD(kv, "meanRt", 0),
                            RtvSdMs = GetD(kv, "rtvSd", 0),
                            RtvCvPct = GetD(kv, "rtvCv", 0),
                            RtvIqrMs = GetD(kv, "rtvIqr", 0),
                            MeanHoldMs = GetD(kv, "hold", 0),
                            Omissions = (int)GetD(kv, "om", 0),
                            Commissions = (int)GetD(kv, "com", 0),
                            TimerResUs = _store.QpcResolutionUs
                        };
                    }
                    WriteJson(res, "{\"ok\":true}");
                }
                else if (p == "/api/vault/save" && req.HttpMethod == "POST")
                {
                    string body = new StreamReader(req.InputStream, Encoding.UTF8).ReadToEnd();
                    var kv = ParseFlatJson(body);
                    string dose = kv.ContainsKey("dose") ? kv["dose"] : "27mg";
                    int focus = (int)GetD(kv, "focus", 7);
                    int fatigue = (int)GetD(kv, "fatigue", 5);
                    double sleepH = GetD(kv, "sleep", 6.5);

                    double hm, hs, hc, hi, im, isd, icv, iiqr;
                    double bsPct;
                    int sw;
                    double activeRtv;
                    lock (_store.Sync)
                    {
                        TelemetryStore.CalcStats(_store.HoldValues, out hm, out hs, out hc, out hi);
                        TelemetryStore.CalcStats(_store.IkiValues, out im, out isd, out icv, out iiqr);
                        bsPct = _store.TotalKeys > 0 ? (_store.BackspaceCount * 100.0 / _store.TotalKeys) : 0;
                        sw = _store.WindowSwitchCount;
                        activeRtv = _store.LastActive != null ? _store.LastActive.RtvSdMs : 0;
                    }

                    var inv = CultureInfo.InvariantCulture;
                    string ts = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
                    string summaryJson = string.Format(inv,
                        "{{\"schema\":\"MentalTrace-WindowSummary-v1\",\"rawTextBytes\":0,\"timestamp\":\"{0}\",\"dose\":\"{1}\",\"focus\":{2},\"fatigue\":{3},\"sleepH\":{4:F1},\"activeRtvSdMs\":{5:F1},\"holdMeanMs\":{6:F1},\"ikiMeanMs\":{7:F1},\"ikiSdMs\":{8:F1},\"ikiIqrMs\":{9:F1},\"backspacePct\":{10:F1},\"windowSwitches\":{11}}}",
                        ts, TelemetryStore.Esc(dose), focus, fatigue, sleepH, activeRtv, hm, im, isd, iiqr, bsPct, sw);

                    var saved = _vault.SaveEncryptedWindowSummary(summaryJson);
                    var entry = new VaultSnapshotSummary
                    {
                        Id = "S" + (_store.VaultHistory.Count + 1),
                        Timestamp = DateTime.Now.ToString("HH:mm:ss"),
                        Dose = dose,
                        Focus = focus,
                        Fatigue = fatigue,
                        SleepH = sleepH,
                        ActiveRtvMs = Math.Round(activeRtv, 1),
                        IkiMeanMs = Math.Round(im, 1),
                        IkiSdMs = Math.Round(isd, 1),
                        HoldMeanMs = Math.Round(hm, 1),
                        BackspacePct = Math.Round(bsPct, 1),
                        WindowSwitches = sw,
                        Sha256Short = saved.Item2.Substring(0, 16),
                        FileName = saved.Item1
                    };
                    lock (_store.Sync) { _store.VaultHistory.Add(entry); }

                    WriteJson(res, string.Format(inv,
                        "{{\"ok\":true,\"file\":\"{0}\",\"sha256\":\"{1}\",\"vaultDir\":\"{2}\"}}",
                        TelemetryStore.Esc(saved.Item1), saved.Item2, TelemetryStore.Esc(_vault.VaultDir)));
                }
                else if (p == "/api/vault/wipe" && req.HttpMethod == "POST")
                {
                    int deleted = _vault.WipeVaultCryptoShred();
                    lock (_store.Sync) { _store.VaultHistory.Clear(); }
                    WriteJson(res, string.Format("{{\"ok\":true,\"deleted\":{0}}}", deleted));
                }
                else if (p == "/api/export/csv")
                {
                    var inv = CultureInfo.InvariantCulture;
                    var csv = new StringBuilder();
                    csv.AppendLine("seq,time,hold_ms,iki_ms,flight_ms,is_backspace,is_pause,raw_char_stored");
                    lock (_store.Sync)
                    {
                        foreach (var k in _store.RecentKeys)
                        {
                            csv.AppendFormat(inv, "{0},{1},{2:F1},{3:F1},{4:F1},{5},{6},NULL_0_BYTE\r\n",
                                k.Seq, k.TimeStr, k.HoldMs, k.IkiMs, k.FlightMs, k.IsBackspace ? 1 : 0, k.IsPause ? 1 : 0);
                        }
                    }
                    byte[] bytes = Encoding.UTF8.GetBytes(csv.ToString());
                    res.ContentType = "text/csv; charset=utf-8";
                    res.Headers.Add("Content-Disposition", "attachment; filename=MentalTrace_Win32_Metrics.csv");
                    res.ContentLength64 = bytes.Length;
                    res.OutputStream.Write(bytes, 0, bytes.Length);
                }
                else
                {
                    res.StatusCode = 404;
                    WriteJson(res, "{\"error\":\"not_found\"}");
                }
            }
            catch (Exception ex)
            {
                res.StatusCode = 500;
                WriteJson(res, "{\"error\":\"" + TelemetryStore.Esc(ex.Message) + "\"}");
            }
            finally
            {
                try { res.OutputStream.Close(); } catch { }
            }
        }

        private static void WriteJson(HttpListenerResponse res, string json)
        {
            byte[] bytes = Encoding.UTF8.GetBytes(json);
            res.ContentType = "application/json; charset=utf-8";
            res.ContentLength64 = bytes.Length;
            res.OutputStream.Write(bytes, 0, bytes.Length);
        }

        private static Dictionary<string, string> ParseFlatJson(string json)
        {
            var dict = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            if (string.IsNullOrWhiteSpace(json)) return dict;
            string s = json.Trim().Trim('{', '}');
            foreach (var part in s.Split(','))
            {
                int idx = part.IndexOf(':');
                if (idx <= 0) continue;
                string k = part.Substring(0, idx).Trim().Trim('"');
                string v = part.Substring(idx + 1).Trim().Trim('"');
                dict[k] = v;
            }
            return dict;
        }

        private static double GetD(Dictionary<string, string> kv, string key, double def)
        {
            double val;
            if (kv.ContainsKey(key) && double.TryParse(kv[key], NumberStyles.Any, CultureInfo.InvariantCulture, out val))
                return val;
            return def;
        }

        private void Cleanup()
        {
            _running = false;
            try { _uiTimer.Stop(); } catch { }
            try { StopPassiveCapture(); } catch { }
            if (_winEventHook != IntPtr.Zero)
            {
                Native.UnhookWinEvent(_winEventHook);
                _winEventHook = IntPtr.Zero;
            }
            try { if (_listener != null) _listener.Stop(); } catch { }
            try { if (_trayIcon != null) { _trayIcon.Visible = false; _trayIcon.Dispose(); _trayIcon = null; } } catch { }
            try { if (_trayAppIcon != null) { _trayAppIcon.Dispose(); _trayAppIcon = null; } } catch { }
        }
    }

    static class Program
    {
        [STAThread]
        static void Main(string[] args)
        {
            bool noBrowser = args.Any(a => a.Equals("--no-browser", StringComparison.OrdinalIgnoreCase));
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new ControlForm(!noBrowser));
        }
    }
}
