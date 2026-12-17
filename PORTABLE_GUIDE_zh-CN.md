# HaploViz v1.2 可移植版 · 2026-12-17

此目录包含 HaploViz 计算端、浏览器可视化编辑器、测试数据和自动化测试。
计算端兼容 Windows 与 Linux，不依赖 `pysam`；Web 编辑器已经编译完成，
运行时不需要 Node.js。

## 环境要求

- Python 3.10 或更高版本
- `numpy >= 1.24`
- `pandas >= 2.1`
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

结果写入 `example_output`。其中的 `demo.project.json` 可以导入 Web 编辑器。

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

## v1.2 编辑与保存

- 画布上方的“拖动后局部优化”默认开启；松开节点后调整附近节点，保留落点和其他固定节点。关闭后仅手动移动。
- 拖动与局部优化合为一次撤销/重做。
- 日常保存建议导出“编辑后完整项目”，下次通过“项目”按钮直接打开。
- “编辑状态文件”只保存编辑设置；恢复时先打开对应项目，再通过“状态”按钮导入。
- 两种保存方式都不保存撤销/重做历史。
- 新增功能包括多种布局、画布尺寸、固定节点、样本显示筛选、位点选择后重算、基因型查看与比较、差异数量的数字/短线显示。

## 分析与导入检查

- 变异记录以 CHROM、POS、REF、ALT 组合判重。重复变异或筛选后没有可用位点时会停止分析。
- 网络只接收完整的基因型。默认排除所选位点存在缺失的样本。放宽阈值后如果仍纳入缺失基因型，程序会提示受影响人数并停止。
- 新编辑状态会校验样本、分组和单倍型归属。旧版状态缺少样本摘要时，导入后请核对样本设置。
- 编辑器恢复样本时会保留已有坐标，并补齐新增节点的位置。批量布局只作用于画布可见节点。

## 版本冻结与复现

- 软件版本：1.2.0；冻结日期：2026-12-17（Asia/Shanghai）。项目 JSON schema 仍为 1.0。
- `web/` 是已构建成品；`web-source/` 是对应的前端源码、测试和 npm 锁文件。
- 重建前端：在 `web-source/` 内执行 `npm ci`、`npm test`、`npm run build`，成品位于该目录下的 `dist/`。
- `MANIFEST.sha256` 记录本包各文件校验值；`RELEASE_INFO.json` 记录版本与验证环境。
- 本地 4173 端口已有服务时，先停止旧服务，或用 `python start_web.py --port 4174` 启动本版。
- 浏览器编辑器只需 Python 标准库提供本机服务；VCF 计算需安装 requirements.txt 中的科学计算依赖。

## 直接打开测试项目

启动 Web 后点击“项目”，选择 `test_data/test_json/demo.project.json`，无需先运行 VCF 计算。
样本名称为 TEST_SAMPLE_0001 等，分组为 TEST_GROUP_A 至 TEST_GROUP_D。
`test_json/` 只包含可导入的项目 JSON；VCF 等输入在 `test_data/regional_fixture/`。
