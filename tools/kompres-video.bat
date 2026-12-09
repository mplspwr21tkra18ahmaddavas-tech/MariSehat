@echo off
chcp 65001 >nul
REM ============================================================
REM  Kompres-video: memotong dan mengecilkan video gerakan latihan
REM  Cara pakai: seret satu atau beberapa file video ke ikon file ini.
REM  Hasil: file baru bernama NAMA_siap.mp4 di folder yang sama.
REM  Butuh ffmpeg. Pasang sekali lewat PowerShell: winget install Gyan.FFmpeg
REM
REM  Pengaturan (ubah angkanya bila perlu):
REM    DURASI  = batas panjang klip dalam detik (diambil dari awal video)
REM    TINGGI  = tinggi maksimal video dalam piksel (720 = HD)
REM ============================================================
set DURASI=10
set TINGGI=720

where ffmpeg >nul 2>nul
if errorlevel 1 goto noffmpeg
if "%~1"=="" goto kosong

:loop
if "%~1"=="" goto selesai
echo.
echo Memproses: %~nx1
ffmpeg -hide_banner -loglevel error -y -i "%~1" -t %DURASI% -vf "scale=-2:'min(%TINGGI%,ih)',format=yuv420p" -an -c:v libx264 -crf 28 -preset slow -movflags +faststart "%~dpn1_siap.mp4"
if errorlevel 1 (echo GAGAL: %~nx1) else (echo Selesai: %~n1_siap.mp4)
shift
goto loop

:noffmpeg
echo ffmpeg belum terpasang. Buka PowerShell lalu jalankan: winget install Gyan.FFmpeg
echo Setelah selesai, tutup semua jendela dan coba lagi.
pause
exit /b 1

:kosong
echo Seret file video ke ikon file ini, jangan dibuka langsung.
pause
exit /b 1

:selesai
echo.
echo Semua selesai. Periksa ukuran file hasilnya, maksimal 25 MB.
pause
