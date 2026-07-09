Add-Type -AssemblyName System.Drawing

$files = @("assets\splash.png", "assets\adaptive-icon.png", "assets\favicon.png")
foreach ($file in $files) {
    if (Test-Path $file) {
        $img = [System.Drawing.Image]::FromFile($file)
        $newFile = $file -replace '.png', '_new.png'
        $img.Save($newFile, [System.Drawing.Imaging.ImageFormat]::Png)
        $img.Dispose()
        Remove-Item -Path $file -Force
        Rename-Item -Path $newFile -NewName (Split-Path $file -Leaf)
    }
}
