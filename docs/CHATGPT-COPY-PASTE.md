# ChatGPT Director — cách tạo JSON không lỗi

Không dùng một prompt tĩnh cho mọi project. Mở Firm Local Studio và bấm:

1. **Copy prompt cho ChatGPT** ở bước Film Brief; hoặc
2. **Copy Master Prompt** ở bước Generate.

Hai nút này gọi cùng một prompt động: prompt chứa đúng resolution, FPS,
quality, take count, Film Brief, project ID bắt buộc và `STRICT OUTPUT
CONTRACT` của validator hiện tại.

ChatGPT phải trả **một code block `json` duy nhất**, không thêm giải thích.
ChatGPT sẽ hiện nút Copy trực tiếp trên code block, giúp copy Blueprint nhanh.
Prompt yêu cầu model tự kiểm tra ID, enum, shot duration, dialogue, cinematic
plan, reference packing và toàn bộ continuity ledger trước khi trả.

Nếu ID đã thuộc một Blueprint/checkpoint khác, Generate hiển thị
**Tạo project ID mới & tiếp tục**. Thao tác này giữ nguyên nội dung và cấu hình
JSON hiện tại nhưng đổi sang ID mới; checkpoint, take đã duyệt và output cũ
không bị ghi đè. Để Resume project cũ thì mở Production với Blueprint gốc thay vì
fork.

Không copy ID từ một câu trả lời ChatGPT cũ. Prompt mới cấp một ID bất biến cho
đúng story/settings hiện tại; chỉ Repair mode mới được giữ ID gốc.

Nếu JSON đã paste rồi mới báo lỗi, bấm **Copy yêu cầu sửa JSON** trong repair
panel. Nút này gửi cùng strict contract, lỗi validator thật và toàn bộ JSON cũ;
ChatGPT phải sửa toàn bộ lỗi trong một lần, không tự ý xóa cast/prop/dialogue.

Không copy một prompt cũ đã lưu trong chat vì selected settings hoặc validator
có thể đã thay đổi. Luôn sinh prompt mới từ UI.

`docs/CHATGPT-DIRECTOR.md` là hợp đồng ngôn ngữ hiện tại; JSON structure mẫu
được lấy trực tiếp từ `examples/studio-demo.json`.
