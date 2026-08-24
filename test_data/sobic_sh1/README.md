# Sobic.001G152901 realistic-size test fixture

This fixture is based on the supplied regional VCF and is intended only for
HaploViz development and testing.

- Original VCF: `../Sobic.001G152901.vcf.gz` (unchanged)
- Derived VCF: `Sobic.001G152901.with_synthetic_indels.vcf.gz`
- Samples: 1231
- Variants after adding synthetic INDELs: 17
- Samples with complete selected-site genotypes: 1184
- Distinct complete patterns: 54

The three added INDEL records are deliberately synthetic. They are marked with
the `HV_SYNTHETIC` INFO flag and copy genotype patterns from nearby real SNPs.
They must not be interpreted as observed biological variants.

## Default processing assumptions

The regional VCF is small enough to load fully into memory. The fixture uses
standard gzip reading plus pandas/numpy; it does not require pysam.

Variant defaults:

- require `FILTER=PASS`
- missing rate <= 0.05
- minor allele frequency >= 0.01
- heterozygosity rate is reported but not filtered by default

Default genotype-combination mode:

- no missing genotype at a selected site
- unphased allele order is canonicalized
- `0/1`, `1/0`, `0|1`, and `1|0` are all treated as `0/1`
- heterozygous samples remain in the analysis

Because the supplied genotypes are unphased, the expected table represents
unphased multilocus genotype combinations rather than ordered chromosome
haplotypes. Only samples with missing selected-site genotypes are excluded;
their reasons remain explicit in `sample_haplotype_assignments.tsv`.

All 54 patterns are retained in `expected_haplotypes.tsv`. HaploViz v1.0
defaults to the independent `top_n` display policy, so
`expected_haplotype_display.tsv` contains the 10 most abundant patterns.

## Files

- `variant_stats.tsv`: per-site QC and default-filter decision
- `sample_groups.tsv`: two-column (`sample_id`, `group`) genotype-independent synthetic sources for pie-chart testing
- `selected_sites.tsv`: manual site order, including one explicit filter override
- `cds_regions.bed`: CDS intervals in 0-based half-open BED coordinates
- `regions.tsv`: gene-level region metadata in 1-based inclusive coordinates
- `sample_haplotype_assignments.tsv`: included/excluded state for every sample
- `expected_haplotypes.tsv`: complete uncollapsed expected patterns
- `expected_haplotype_display.tsv`: expected default top-10 display
- `default_config.json`: HaploViz v1.0 processing and display defaults
