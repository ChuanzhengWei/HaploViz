from __future__ import annotations


_WINDOWS_RESERVED_NAMES = {
    "CON",
    "PRN",
    "AUX",
    "NUL",
    *(f"COM{index}" for index in range(1, 10)),
    *(f"LPT{index}" for index in range(1, 10)),
}
_INVALID_FILENAME_CHARACTERS = set('<>:"/\\|?*')


def validate_output_prefix(prefix: str | None) -> str | None:
    if prefix is None:
        return None
    normalized = prefix.strip()
    if not normalized:
        raise ValueError("output prefix cannot be empty")
    if normalized in {".", ".."}:
        raise ValueError("output prefix cannot be '.' or '..'")
    if normalized[-1] in {".", " "}:
        raise ValueError("output prefix cannot end with a dot or space")
    if any(
        character in _INVALID_FILENAME_CHARACTERS or ord(character) < 32
        for character in normalized
    ):
        raise ValueError(
            "output prefix must be a file-name prefix without path separators "
            'or any of these characters: <>:"/\\|?*'
        )
    if normalized.upper() in _WINDOWS_RESERVED_NAMES:
        raise ValueError(f"output prefix is reserved on Windows: {normalized}")
    return normalized


def prefixed_name(prefix: str | None, base_name: str) -> str:
    normalized = validate_output_prefix(prefix)
    return f"{normalized}.{base_name}" if normalized else base_name
