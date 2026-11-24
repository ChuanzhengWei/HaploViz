@echo off
setlocal
cd /d "%~dp0"

set "HAPLOVIZ_PYTHON=python"
where py >nul 2>&1
if not errorlevel 1 set "HAPLOVIZ_PYTHON=py -3"

%HAPLOVIZ_PYTHON% HaploViz.py ^
  --vcf "test_data\regional_fixture\test_variants.vcf.gz" ^
  --groups "test_data\regional_fixture\sample_groups.tsv" ^
  --sites "test_data\regional_fixture\selected_sites.tsv" ^
  --cds "test_data\regional_fixture\cds_regions.bed" ^
  --config "test_data\regional_fixture\default_config.json" ^
  --output "example_output" ^
  --prefix "demo"

if errorlevel 1 (
  echo.
  echo [HaploViz] Example run failed.
  pause
  exit /b 1
)

echo.
echo [HaploViz] Example output: %~dp0example_output
pause
