using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Security.Cryptography;
using System.Text;
using System.Threading;

namespace GameTimeWatcher
{
    [DataContract]
    public class WatcherConfig
    {
        [DataMember(Name = "enabled")]
        public bool Enabled { get; set; }

        [DataMember(Name = "gamesFile")]
        public string GamesFile { get; set; }

        [DataMember(Name = "pidFile")]
        public string PidFile { get; set; }

        [DataMember(Name = "appExe")]
        public string AppExe { get; set; }

        [DataMember(Name = "appArgs")]
        public string[] AppArgs { get; set; }

        [DataMember(Name = "pollIntervalMs")]
        public int PollIntervalMs { get; set; }
    }

    [DataContract]
    public class GameEntry
    {
        [DataMember(Name = "exe")]
        public string Exe { get; set; }
    }

    internal static class Program
    {
        private static string ComputeShortHash(string input)
        {
            using (var sha = SHA256.Create())
            {
                byte[] hash = sha.ComputeHash(Encoding.UTF8.GetBytes((input ?? "").ToLowerInvariant()));
                var sb = new StringBuilder(16);
                for (int i = 0; i < 8; i++)
                {
                    sb.Append(hash[i].ToString("x2"));
                }
                return sb.ToString();
            }
        }

        private static T ReadJsonFile<T>(string path) where T : class
        {
            if (string.IsNullOrEmpty(path) || !File.Exists(path)) return null;
            using (var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
            {
                var serializer = new DataContractJsonSerializer(typeof(T));
                return serializer.ReadObject(fs) as T;
            }
        }

        private static string NormalizeExeKey(string exe)
        {
            if (string.IsNullOrWhiteSpace(exe)) return null;
            string s = exe.Trim().ToLowerInvariant();
            if (s.EndsWith(".exe")) s = s.Substring(0, s.Length - 4);
            return string.IsNullOrEmpty(s) ? null : s;
        }

        private static string QuoteArgument(string arg)
        {
            if (string.IsNullOrEmpty(arg)) return "\"\"";
            if (arg.IndexOfAny(new[] { ' ', '\t', '"' }) < 0) return arg;
            var sb = new StringBuilder();
            sb.Append('"');
            int backslashes = 0;
            foreach (char c in arg)
            {
                if (c == '\\')
                {
                    backslashes++;
                }
                else if (c == '"')
                {
                    sb.Append('\\', backslashes * 2 + 1);
                    sb.Append('"');
                    backslashes = 0;
                }
                else
                {
                    if (backslashes > 0)
                    {
                        sb.Append('\\', backslashes);
                        backslashes = 0;
                    }
                    sb.Append(c);
                }
            }
            if (backslashes > 0)
            {
                sb.Append('\\', backslashes * 2);
            }
            sb.Append('"');
            return sb.ToString();
        }

        private static string BuildArguments(string[] args)
        {
            if (args == null || args.Length == 0) return "";
            var parts = new string[args.Length];
            for (int i = 0; i < args.Length; i++)
            {
                parts[i] = QuoteArgument(args[i]);
            }
            return string.Join(" ", parts);
        }

        private static bool IsMainAppRunning(WatcherConfig config)
        {
            string expectedProcName = !string.IsNullOrEmpty(config.AppExe)
                ? Path.GetFileNameWithoutExtension(config.AppExe).ToLowerInvariant()
                : "";

            if (!string.IsNullOrEmpty(config.PidFile) && File.Exists(config.PidFile))
            {
                try
                {
                    string raw = File.ReadAllText(config.PidFile).Trim();
                    int pid;
                    if (int.TryParse(raw, out pid) && pid > 0)
                    {
                        using (var proc = Process.GetProcessById(pid))
                        {
                            if (!proc.HasExited)
                            {
                                if (string.IsNullOrEmpty(expectedProcName) ||
                                    string.Equals(proc.ProcessName, expectedProcName, StringComparison.OrdinalIgnoreCase))
                                {
                                    return true;
                                }
                            }
                        }
                    }
                }
                catch
                {
                    // Process exited or inaccessible
                }
            }

            // Extra fallback for packaged builds where process name is unique ("GameTime Tracker")
            if (!string.IsNullOrEmpty(expectedProcName) && expectedProcName != "electron")
            {
                Process[] matches = Process.GetProcessesByName(expectedProcName);
                try
                {
                    if (matches.Length > 0) return true;
                }
                finally
                {
                    foreach (var p in matches) p.Dispose();
                }
            }

            return false;
        }

        private static HashSet<string> GetRunningProcessNames()
        {
            var running = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            Process[] all = Process.GetProcesses();
            foreach (var p in all)
            {
                try
                {
                    if (!string.IsNullOrEmpty(p.ProcessName))
                    {
                        running.Add(p.ProcessName.ToLowerInvariant());
                    }
                }
                catch
                {
                    // Ignore inaccessible processes
                }
                finally
                {
                    p.Dispose();
                }
            }
            return running;
        }

        private static void LaunchMainApp(WatcherConfig config)
        {
            if (string.IsNullOrEmpty(config.AppExe) || !File.Exists(config.AppExe)) return;

            var psi = new ProcessStartInfo
            {
                FileName = config.AppExe,
                Arguments = BuildArguments(config.AppArgs),
                WorkingDirectory = Path.GetDirectoryName(config.AppExe) ?? "",
                UseShellExecute = false,
                CreateNoWindow = true
            };

            using (var proc = Process.Start(psi))
            {
                // Detached launch; nothing else needed
            }
        }

        [STAThread]
        private static int Main(string[] args)
        {
            string configPath = null;
            for (int i = 0; i < args.Length - 1; i++)
            {
                if (string.Equals(args[i], "--config", StringComparison.OrdinalIgnoreCase))
                {
                    configPath = args[i + 1];
                    break;
                }
            }

            if (string.IsNullOrEmpty(configPath))
            {
                string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
                configPath = Path.Combine(appData, "GameTime Tracker", "watcher-config.json");
            }

            bool createdNew;
            string mutexName = "Local\\GameTimeTrackerWatcher_" + ComputeShortHash(configPath);
            using (var mutex = new Mutex(true, mutexName, out createdNew))
            {
                if (!createdNew)
                {
                    return 0;
                }

                WatcherConfig config = null;
                DateTime lastConfigWrite = DateTime.MinValue;
                DateTime lastGamesWrite = DateTime.MinValue;
                var watchedExes = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                var suppressedUntilClosed = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                bool wasAppRunning = false;
                DateTime launchGraceUntil = DateTime.MinValue;

                while (true)
                {
                    int pollMs = 3000;
                    try
                    {
                        if (!File.Exists(configPath))
                        {
                            Thread.Sleep(pollMs);
                            continue;
                        }

                        DateTime cfgWrite = File.GetLastWriteTimeUtc(configPath);
                        if (config == null || cfgWrite != lastConfigWrite)
                        {
                            var loaded = ReadJsonFile<WatcherConfig>(configPath);
                            if (loaded != null)
                            {
                                config = loaded;
                                lastConfigWrite = cfgWrite;
                            }
                        }

                        if (config == null)
                        {
                            Thread.Sleep(pollMs);
                            continue;
                        }

                        if (!config.Enabled)
                        {
                            // Setting disabled by user; exit cleanly
                            return 0;
                        }

                        if (config.PollIntervalMs >= 1000 && config.PollIntervalMs <= 30000)
                        {
                            pollMs = config.PollIntervalMs;
                        }

                        // Reload games list only when games JSON changes
                        if (!string.IsNullOrEmpty(config.GamesFile) && File.Exists(config.GamesFile))
                        {
                            DateTime gamesWrite = File.GetLastWriteTimeUtc(config.GamesFile);
                            if (gamesWrite != lastGamesWrite)
                            {
                                var games = ReadJsonFile<List<GameEntry>>(config.GamesFile);
                                if (games != null)
                                {
                                    var next = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                                    foreach (var g in games)
                                    {
                                        string key = NormalizeExeKey(g != null ? g.Exe : null);
                                        if (key != null) next.Add(key);
                                    }
                                    watchedExes = next;
                                    lastGamesWrite = gamesWrite;
                                }
                            }
                        }

                        // During grace window after launching main app, avoid double-launching
                        if (DateTime.UtcNow < launchGraceUntil)
                        {
                            wasAppRunning = true;
                            Thread.Sleep(pollMs);
                            continue;
                        }

                        bool appRunning = IsMainAppRunning(config);
                        if (appRunning)
                        {
                            wasAppRunning = true;
                            Thread.Sleep(pollMs);
                            continue;
                        }

                        // If main app just exited, snapshot currently running games so we don't immediately re-open
                        if (wasAppRunning)
                        {
                            wasAppRunning = false;
                            if (watchedExes.Count > 0)
                            {
                                var currentRunning = GetRunningProcessNames();
                                foreach (var exe in watchedExes)
                                {
                                    if (currentRunning.Contains(exe))
                                    {
                                        suppressedUntilClosed.Add(exe);
                                    }
                                }
                            }
                            Thread.Sleep(pollMs);
                            continue;
                        }

                        if (watchedExes.Count == 0)
                        {
                            Thread.Sleep(5000);
                            continue;
                        }

                        var runningProcs = GetRunningProcessNames();

                        // Clear suppression for games that have closed
                        suppressedUntilClosed.RemoveWhere(exe => !runningProcs.Contains(exe));

                        // Check if any non-suppressed watched game has launched
                        string triggeredExe = null;
                        foreach (var exe in watchedExes)
                        {
                            if (runningProcs.Contains(exe) && !suppressedUntilClosed.Contains(exe))
                            {
                                triggeredExe = exe;
                                break;
                            }
                        }

                        if (triggeredExe != null)
                        {
                            suppressedUntilClosed.Add(triggeredExe);
                            LaunchMainApp(config);
                            wasAppRunning = true;
                            launchGraceUntil = DateTime.UtcNow.AddSeconds(10);
                        }
                    }
                    catch
                    {
                        // Resilient loop: ignore transient I/O errors and retry on next poll
                    }

                    Thread.Sleep(pollMs);
                }
            }
        }
    }
}
