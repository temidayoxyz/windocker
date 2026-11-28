# Restores taskbar visibility after an abnormal Windocker exit.
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class WindockerTaskbarRecovery
{
    private delegate bool WindowCallback(IntPtr window, IntPtr context);

    [DllImport("user32.dll")]
    private static extern bool EnumWindows(WindowCallback callback, IntPtr state);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetClassName(IntPtr window, StringBuilder name, int capacity);

    [DllImport("user32.dll")]
    private static extern bool ShowWindowAsync(IntPtr window, int command);

    public static int Restore()
    {
        int restored = 0;
        EnumWindows((window, state) =>
        {
            var name = new StringBuilder(64);
            GetClassName(window, name, name.Capacity);
            var text = name.ToString();
            if ((text == "Shell_TrayWnd" || text == "Shell_SecondaryTrayWnd") &&
                ShowWindowAsync(window, 8))
            {
                restored++;
            }
            return true;
        }, IntPtr.Zero);
        return restored;
    }
}
'@

$restored = [WindockerTaskbarRecovery]::Restore()
if ($restored -eq 0) {
    Write-Warning 'No taskbar window could be shown. Make sure Windows Explorer is running.'
} else {
    Write-Host "Requested visibility for $restored taskbar window(s)."
}
