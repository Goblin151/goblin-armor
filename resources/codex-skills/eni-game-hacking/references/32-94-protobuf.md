# 9.4 Protobuf 识别

很多游戏用 Google Protobuf 做数据序列化。识别特征：

```
1. 抓包数据有明显的 varint 编码模式:
   - 高字节的 MSB (bit 7) 被设为 1 表示还有后续字节
   - 结构: [field_number << 3 | wire_type][length/value]

2. wire_type 常见值:
   0 = Varint (整数)
   2 = Length-delimited (字符串/嵌套消息/字节数组)

3. 如果你能获取游戏使用的 .proto 文件:
   protoc --decode_raw < packet.bin  → 自动解析
   protoc --decode PackageName msg.proto < packet.bin  → 按 schema 解析
```

---

# 十、反作弊深度对抗

> 决定辅助工具能否在受保护游戏中稳定运行的关键技术。

> 索引：见 SKILL.md 的「章节索引」。
