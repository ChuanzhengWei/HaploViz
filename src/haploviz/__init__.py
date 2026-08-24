"""HaploViz regional genotype-combination processing."""

from .analysis import AnalysisResult, analyze
from .config import AnalysisConfig
from .vcf import VCFData, read_vcf

__all__ = ["AnalysisConfig", "AnalysisResult", "VCFData", "analyze", "read_vcf"]
__version__ = "1.0.0"
