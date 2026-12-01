# 8. appended payload / trailer 保护

很多 APK 内置 ELF 有尾部 payload，不一定是纯标准 ELF。常见结构：

```text
[ELF body][payload bytes][payload_size:uint64_le][magic:8/16 bytes]
```

验证模板：

```python
import struct

def check_tail(original, patched, magic=b'LLGATE1\0'):
    tail = original[-16:]
    size = struct.unpack('<Q', tail[:8])[0]
    mg = tail[8:]
    off = len(original) - 16 - size
    assert mg == magic
    assert off >= 0
    assert original[off:] == patched[off:]
```

如果 magic、payload_size、payload_offset 或 payload 区域改变，立即回滚。

> 索引：见 SKILL.md 的「章节索引」。
