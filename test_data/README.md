# HaploViz 合成测试数据

本目录包含小型合成数据、去标识回归测试输入，以及可直接导入的 Web 示例项目。

`regional_fixture/` 保存较大规模的去标识回归测试输入，样本和分组均使用测试名称。
`test_json/demo.project.json` 是可直接通过 Web 编辑器“项目”按钮打开的示例。

根目录的小数据集为完全合成数据；regional_fixture 的基因型矩阵沿用历史回归夹具，
身份名称及坐标已替换为测试标识，不能作为真实基因或群体研究数据使用。
运行 `python test_data/build_test_project.py` 可以重新生成 Web 示例 JSON。

## 数据集概览

- 目标区域：`chrHV1:1-400`
- 样本数：12
- 群体数：3（`TEST_GROUP_A`、`TEST_GROUP_B`、`TEST_GROUP_C`）
- 变异数：10
- 变异类型：6 个 SNP、1 个多等位 SNP、1 个插入、2 个缺失
- 基因模型：正链基因 `TEST_GENE_SMALL`，包含两个 CDS 区间
- 基因型：以已定相二倍体基因型为主，并包含缺失及未定相边界情况

## 文件说明

| 文件 | 用途 |
|---|---|
| `reference.fa` | 400 bp 合成参考序列 |
| `reference.fa.fai` | 参考序列索引，便于支持 htslib/samtools 的程序直接读取 |
| `target_region.vcf` | 目标区域的 SNP、INDEL 和样本基因型 |
| `sample_groups.tsv` | 样本分组、亚群、颜色与展示顺序 |
| `selected_sites.tsv` | 用户手工选择并指定展示顺序的 6 个位点 |
| `cds_regions.bed` | 两个 CDS 区间及基因、转录本、外显子编号 |
| `regions.tsv` | 目标区域和基因模型的简明元数据 |
| `expected_selected_haplotypes.tsv` | 手选位点上预期得到的单倍型，作为后续自动测试的金标准 |
| `test_cases.tsv` | 数据集中刻意设置的特殊场景与预期处理方式 |

## 坐标约定

- VCF、`selected_sites.tsv` 和 `regions.tsv` 使用 **1-based、闭区间** 坐标。
- BED 使用 **0-based、左闭右开** 坐标。
- 因此 `cds_regions.bed` 中的 `0-150` 对应 VCF 坐标 `1-150`，`200-400` 对应 `201-400`。

## 关键测试点

1. `chrHV1:100 A>ATG`：插入。
2. `chrHV1:142 AA>A` 和 `chrHV1:288 AAA>A`：不同长度的缺失。
3. `chrHV1:180 A>C,G`：位于非 CDS 区域的多等位 SNP；样本 `TEST_SAMPLE_0011` 为 `1|2`。
4. 样本 `TEST_SAMPLE_0012` 在 `chrHV1:180` 为缺失基因型 `./.`。
5. 样本 `TEST_SAMPLE_0008` 在 `chrHV1:330` 为未定相基因型 `1/0`。
6. 手选位点同时覆盖 SNP、INDEL、多等位位点、CDS 和非 CDS 区域。
7. `expected_selected_haplotypes.tsv` 使用 VCF 等位基因编号，位点顺序严格来自 `selected_sites.tsv` 的 `display_order`。

## 建议的后续扩展数据

当前小数据集适合功能开发与精确断言。后续可另外增加：

- 含重复样本名、分组文件缺失样本和 VCF 未分组样本的错误输入集；
- 单倍体、多倍体、完全未定相和混合倍性数据；
- 结构变异、星号等位基因、符号等位基因以及规范化前后的 INDEL；
- 跨越 CDS 边界、负链基因、多转录本和重叠基因；
- 大样本、大区域和高缺失率数据，用于性能测试；
- bgzip 压缩的 VCF 及其 tabix 索引，用于区域随机访问测试。
