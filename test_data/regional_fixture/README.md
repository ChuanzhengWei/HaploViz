# Generic regression fixture

All identities and coordinates in this fixture are testing labels:

- Gene: `TEST_GENE_001`; transcript: `TEST_TRANSCRIPT_001`.
- Chromosome: `chrTEST1`; samples: `TEST_SAMPLE_0001` through `TEST_SAMPLE_1231`.
- Groups: `TEST_GROUP_A`, `TEST_GROUP_B`, `TEST_GROUP_C`, `TEST_GROUP_D`.
- 1,231 samples, 17 variants, 10 selected sites, 1,184 included samples and 54 genotype combinations.

The genotype matrix is retained from the previous regression fixture with identifiers removed;
it is not claimed to be a newly simulated population or a biological annotation dataset.
Three artificial INDELs are marked `HV_SYNTHETIC`. Coordinates use a generic test frame.
Group assignments are synthetic labels, not biological populations.

`test_variants.vcf.gz`, `sample_groups.tsv`, `selected_sites.tsv`, `cds_regions.bed`
and `default_config.json` are the CLI inputs. The remaining TSV files provide
expected results and metadata. The default display contains the ten most abundant combinations.

For the Web editor, open `../test_json/demo.project.json` directly using the **项目** button.
Rebuild that file with `python test_data/build_test_project.py` from the release root.
