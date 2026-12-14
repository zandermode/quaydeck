Add-Type -AssemblyName System.Drawing
$bmp=New-Object Drawing.Bitmap 256,256
$g=[Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode='AntiAlias'
$dark=[Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(255,23,24,27))
$lime=[Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(255,194,248,115))
$g.FillRectangle($dark,26,4,204,248)
$g.FillRectangle($dark,4,26,248,204)
foreach($x in 4,208){foreach($y in 4,208){$g.FillEllipse($dark,$x,$y,44,44)}}
foreach($cy in 174,128,82){
  $points=[Drawing.Point[]]@([Drawing.Point]::new(34,$cy),[Drawing.Point]::new(128,$cy-48),[Drawing.Point]::new(222,$cy),[Drawing.Point]::new(128,$cy+48))
  $g.FillPolygon($lime,$points)
  $g.DrawPolygon([Drawing.Pen]::new($dark,11),$points)
}
$g.Dispose()
$stream=[IO.MemoryStream]::new()
$bmp.Save($stream,[Drawing.Imaging.ImageFormat]::Png)
$ico=[IO.BinaryWriter]::new([IO.File]::Create((Join-Path $PWD 'assets/center.ico')))
$ico.Write([byte[]](0,0,1,0,1,0,0,0,0,0,1,0,32,0))
$ico.Write([int]$stream.Length)
$ico.Write([int]22)
$ico.Write($stream.ToArray())
$ico.Dispose()
$bmp.Dispose()
