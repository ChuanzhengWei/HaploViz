@echo off
setlocal
cd /d "%~dp0"

set "HAPLOVIZ_PYTHON=python"
where py >nul 2>&1
if not errorlevel 1 set "HAPLOVIZ_PYTHON=py -3"

%HAPLOVIZ_PYTHON% HaploViz.py ^
  --vcf "test_data\sobic_sh1\Sobic.001G152901.with_synthetic_indels.vcf.gz" ^
  --groups "test_data\sobic_sh1\sample_groups.tsv" ^
  --sites "test_data\sobic_sh1\selected_sites.tsv" ^
  --cds "test_data\sobic_sh1\cds_regions.bed" ^
  --config "test_data\sobic_sh1\default_config.json" ^
  --output "example_output" ^
  --prefix "Sobic.001G152901"

if errorlevel 1 (
  echo.
  echo [HaploViz] Example run failed.
  pause
  exit /b 1
)

echo.
echo [HaploViz] Example output: %~dp0example_output
pause
