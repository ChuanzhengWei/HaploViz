# HaploViz v1.0 可移植版

此目录包含 HaploViz 计算端、浏览器可视化编辑器、测试数据和自动化测试。
计算端兼容 Windows 与 Linux，不依赖 `pysam`；Web 编辑器已经编译完成，
运行时不需要 Node.js。

## 环境要求

- Python 3.10 或更高版本
- `numpy >= 1.24`
- `pandas >= 2.0`
- `matplotlib >= 3.7`

Windows 可双击 `install_dependencies.bat` 安装依赖。Linux 可执行：

```bash
bash install_dependencies.sh
```

## 运行计算端

最简命令：

```powershell
python HaploViz.py --vcf input.vcf.gz --output output
```

运行内置完整测试数据：

- Windows：双击 `run_example.bat`
- Linux：`bash run_example.sh`

结果写入 `example_output`。其中的 `project.json` 可以导入 Web 编辑器。

## 启动 Web 编辑器

- Windows：双击 `启动HaploViz_Web.bat` 或 `start_web.bat`
- Windows停止服务：双击 `停止HaploViz_Web.bat`
- Linux：`bash start_web.sh`
- 通用方式：`python start_web.py`

浏览器默认打开 `http://127.0.0.1:4173/`。Web 服务只绑定本机地址，
按 `Ctrl+C` 停止。可以使用 `python start_web.py --port 8080` 更换端口。

## 运行自动化测试

- Windows：`run_tests.bat`
- Linux：`bash run_tests.sh`

也可以执行：

```powershell
$env:PYTHONPATH = "src"
python -m unittest discover -s tests -v
```

## 目录内容

- `HaploViz.py`：计算端主入口
- `src/haploviz/`：Python 核心源码
- `web/`：已构建的浏览器编辑器
- `test_data/`：VCF、分组、位点、CDS 和预期结果测试文件
- `tests/`：Python 自动化测试
- `requirements.txt`：计算端 Python 依赖
- `README.md`：完整技术说明

不要删除 `src` 或 `web` 目录；启动脚本会相对于当前发布目录定位它们。
