Add-Type -AssemblyName System.Drawing
$imagePath = "assets\icon.png"
$img = [System.Drawing.Image]::FromFile($imagePath)
$img.Save("assets\icon_new.png", [System.Drawing.Imaging.ImageFormat]::Png)
$img.Dispose()
Remove-Item -Path $imagePath -Force
Rename-Item -Path "assets\icon_new.png" -NewName "icon.png"

$imagePath2 = "assets\android-icon-foreground.png"
Copy-Item "assets\icon.png" -Destination $imagePath2 -Force
