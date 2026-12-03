# Firm Local Studio — Hướng dẫn chạy local

Studio v4.1 dùng Phosphene + Ollama làm lõi để tạo phim điện ảnh local. Profile
mặc định đã được chỉnh cho yêu cầu hiện tại. Thông số máy được đọc trực tiếp từ
macOS/`system_profiler`, không lấy từ ENV ghi tay; máy hiện tại được xác minh là:

- Apple M1 Max.
- 10 lõi CPU, 32 lõi GPU, 64 GB unified memory.
- Mục đích thương mại.
- 2560x1440, 30 FPS, High.
- Tối đa 3 take trong ngân sách Blueprint; dừng sớm khi take đã đạt QA 0.98
  trên mọi chiều và qua audio/motion/continuity/boundary.
- ETA H3 lấy trực tiếp từ tier Phosphene; phần LTX/ảnh/âm thanh/QA/upscale chưa
  có ETA sẽ được ghi rõ, không cộng giả.
- Trong tab Production, filmstrip theo shot hiển thị anchor, take raw/normalized
  và preview đã QA ngay khi file hoàn tất. Take tạm luôn được gắn nhãn, không
  nhầm với final master.
- Không cho tạo job trùng Blueprint bất biến; nếu đã có checkpoint thì chỉ
  Resume/monitor job tương ứng.
- H3 Full bf16; mặc định `auto`: cảnh ổn định có thể gom LTX native
  One Shot/Multi-shot. Cảnh H3 khác lấy High Fast 3-step ở take 1; nếu fail
  thì chuyển High Best/v1.3. Thoại, keyframe và continuous chain bắt đầu ở
  Best.
- LTX-2.5 Q8, FLUX 3 Q8 và Qwen3-TTS.
- Một GPU job tại một thời điểm; tối ưu bằng giảm công việc/ngay model step, không
  giảm canvas hay bỏ QA. `runtime-plan.json` giữ tổng task chính xác; retry được
  đếm riêng là attempt. Lip/audio-envelope QA chạy rẻ trước Vision để hỏng thoại
  không phí thêm một vòng VLM.
- Studio không chạy song song nhiều Phosphene/Ollama model trên cùng một GPU
  unified-memory. Song song an toàn chỉ dành cho upload loopback, FFmpeg/CPU
  và prepare không dùng GPU; cảnh tương thích được gom native One Shot để giảm
  số lần khởi động model.

Shot có hơn 8 reference sẽ dùng 7 ảnh riêng + 1 contact sheet cho phần còn lại,
đảm bảo qua được giới hạn input của Phosphene mà không xóa nhân vật/đạo cụ khỏi
kịch bản.

## Không nhầm giữa watermark và provenance

Final MP4 không có watermark hay overlay chữ AI hiển thị. Studio vẫn giữ AI
metadata và `provenance.json`; không gỡ, che hoặc giả mạo dấu vết được model
hay quy định yêu cầu.

Personal/Commercial chỉ là metadata project. Khi bật YuE2, Studio luôn dùng
lane soundtrack tốt nhất, không hạ cấp theo mục đích sử dụng. Reference và
file local vẫn phải đúng nguồn, chủ sở hữu và quyền vận hành thực tế.

Preflight chỉ xác minh trạng thái **model/runtime đã cài**. Studio không thu
thập hoặc suy đoán vùng sử dụng hay doanh thu, không dùng các field này để
chặn khả năng sáng tạo hoặc hạ chất lượng.

## Cài đặt một lần

```sh
nvm use 24.16.0
pnpm install --frozen-lockfile
pnpm start
```

Mặc định Vision local dùng Qwen Instruct cho content và medium tie-break:

```sh
ollama pull qwen3-vl:4b-instruct
```

Nếu chưa có QA Python:

```sh
python3 -m venv .venv-qa
.venv-qa/bin/pip install -r requirements-qa.txt
```

Để khóa đúng visual language của 9 video tham chiếu trên máy này, Studio dùng
một style-only board tại `workspace/.studio-style-pack/`:

```sh
node scripts/build-style-reference-pack.ts \
  --output ./workspace/.studio-style-pack --samples 1 \
  /path/to/reference-1.mp4 /path/to/reference-2.mp4 \
  /path/to/reference-3.mp4 /path/to/reference-4.mp4 \
  /path/to/reference-5.mp4 /path/to/reference-6.mp4 \
  /path/to/reference-7.mp4 /path/to/reference-8.mp4 \
  /path/to/reference-9.mp4
```

Board chỉ điều khiển medium/material/lighting/shape grammar; không copy nhân vật,
story, logo, watermark hay subtitle. Character canonical dùng FLUX 3 với một
style sample riêng; location/prop/shot anchor dùng H3 Image low-memory. H3
Restyle không bật mặc định vì benchmark không tăng chất lượng tương xứng với thêm
khoảng 3.6 phút và 42 GB peak. Nếu `STUDIO_REQUIRE_STYLE_REFERENCES=1`,
preflight sẽ chặn khi board bị thiếu hoặc checksum thay đổi. Style score tối
thiểu mặc định là `0.92`.

Merge các biến mới từ [`.env.example`](.env.example) vào `.env`. Phosphene,
Ollama và model weights không được Studio tự tải hoặc tự đồng ý licence.

## Dùng web Vercel nhưng render vẫn ở máy local

Vercel/host chỉ phục vụ dashboard. Phosphene, Ollama, FFmpeg, workspace và
output vẫn chạy trên Mac:

```sh
pnpm run build:web
# Deploy thư mục dist/. Vercel dùng luôn vercel.json trong repo.
```

Sau khi có domain, cấu hình một lần:

```dotenv
STUDIO_WEB_URL=https://your-studio.vercel.app
```

Chạy `pnpm start`. Studio mở domain đã deploy kèm pairing trong URL fragment.
Token 256-bit được lưu riêng trong browser, đoạn fragment bị xóa khỏi thanh địa
chỉ và không được gửi lên Vercel. Các lần sau chỉ cần vào lại domain; khi local
Studio đang chạy, trang tự kết nối và giữ toàn bộ API.

Token có toàn quyền vận hành Studio nên chỉ dùng trên browser profile tin cậy.
Thiết bị và local bridge phải là cùng một máy vì `127.0.0.1` không trỏ từ điện
thoại qua Mac. Chrome/Edge có thể hỏi quyền Local Network; chọn Cho phép.

Chi tiết Vercel, host tĩnh khác, rotate token và xử lý lỗi nằm tại
[Remote deployment](docs/REMOTE-DEPLOY.md).

## Workflow

1. Chỉ nhập ý tưởng tại Film Brief.
2. Copy prompt cho ChatGPT hoặc dùng local Ollama Director.
3. Dán Blueprint JSON vào Generate.
4. Xem Agent Plan và preflight model/capability thật.
5. Generate; Studio kiểm tra image, motion, audio, continuity và take.
6. Retake từng shot lỗi; không cần render lại toàn bộ nếu checkpoint tương thích.
7. Xuất MP4, subtitle tracks, stems, QA, provenance và timeline.

## Phong cách mặc định

Profile được đo từ bảy video tham chiếu đã gửi:

- hoạt hình painterly stylized 3D / illustrated 2.5D;
- khối mặt và silhouette có thiết kế, tóc/lông thành clump nhất quán;
- surface matte, xúc giác vải/giấy/gỗ/kim loại rõ;
- warm/cool practical light, depth, contact shadow;
- action/comedy trung vị khoảng 2 giây, thường 1.5–3 giây;
- story/montage 2–4 giây;
- drama 3–7+ giây, cho đủ reaction hold.
- fantasy/space reveal 3–7+ giây khi geometry, silhouette hoặc ánh sáng đang biến đổi;
- coverage: wide thiết lập không gian → medium action → insert tiếp xúc/đạo cụ → close reaction → visual echo khi câu chuyện cần.

Target audio:

- 48 kHz stereo.
- -14 LUFS integrated.
- true peak không cao hơn -1.5 dBTP trên bản master đã mã hóa.
- action LRA khoảng 3–6 LU.
- story/montage LRA khoảng 6–10 LU.
- drama LRA khoảng 10–13 LU.

Đây là baseline lập kế hoạch, không phải clip cứng. Câu chuyện vẫn quyết định
thời lượng thật của từng shot.
Nếu bạn sửa hoặc xóa `visualStyle`, ChatGPT và render sẽ dùng đúng nội dung mới
thay vì ép preset cũ trở lại.

## Model routing

- H3 Full/Best: action, motion, physical acting, A/V, H3 Add Sound.
- H3 Turbo 1.3: chỉ bật khi `/status.h3.v13.available` là `true`.
- LTX-2.5 High Q8: dialogue, reaction, character-led shots.
- MiniMax-H3-Image 1 MP low-memory + H3 Restyle BF16: portrait, location, prop
  và keyframe mặc định. FLUX 3 Q8 chỉ còn là fallback.
- Qwen3-VL 4B Instruct + thinking tie-break: Vision QA style/content.
- Qwen3-TTS: dialogue.
- Pixel Spatial x2: chỉ dùng khi Phosphene quảng bá Upscale & Face Fix.
- Phosphene fit-1080p: fallback nếu x2 chưa sẵn sàng.
- ComfyUI/Wan: sidecar tùy chọn, không thay thế Phosphene audio/image stack.

Restyle được chạy bằng runner pinned đã cài trong Phosphene do endpoint
5.0.108 từ chối sai checkpoint BF16 dạng file. Các add-on chưa có adapter
được xác minh khác vẫn là manual tool: Colorize, Ingredients, H3 References Pro
và H3 Flex Turbo Pro.

## Tính năng v4.1

- Structured JSON cho Ollama Director/Revision/Vision.
- Contact sheet thứ tự cho nhiều ảnh Vision.
- Native multi-shot và One Shot có capability preflight.
- Continuation/extend có fallback anchor đã duyệt.
- Reference manifest với rights và first/end frame.
- Optical-flow motion QA local.
- Take cinematic High được kiểm tra bằng 9 frame theo thứ tự để bắt lỗi giải
  phẫu nhất thời, vật thể/limb thừa hoặc thiếu, biến dạng, drift identity,
  texture crawling và lỗi prop/style giữa các frame.
- Optical-flow residual spike nghiêm trọng sẽ bắt buộc retake đúng take đó,
  không đánh dấu pass chỉ vì trung bình cả clip còn ổn.
- Các cut `continuous` được kiểm tra bằng exact decoded frame ở boundary lúc
  chọn take và trên master đã ghép; film-level QA lấy 3 frame mỗi shot theo
  thứ tự để kiểm tra continuity xuyên cảnh.
- Phosphene neural finish tự chọn theo capability.
- Tối đa 3 take + Vision floor 0.82; early-exit ở 0.98 trên mọi chiều.
- Log cập nhật realtime, tách riêng thời gian task hiện tại và tổng job; đồng
  thời hiển thị tiến độ provider, số task đã xong/tổng task ước tính và % tổng
  pipeline không bị lùi khi provider retry cùng task.
- Clock, task hiện tại và high-water % pipeline được lưu trong queue state nên
  reload browser hoặc restart dashboard không bắt đầu lại từ 0.
- Reference image dừng sớm khi một candidate đạt mức xuất sắc trên mọi chiều
  QA; candidate thấp hơn vẫn dùng đủ ngân sách retry/so sánh. Body/profile chỉ
  render khi shot thật cần góc đó và upload Phosphene được tái sử dụng khi
  retry.
- Video take dừng sau take đầu chỉ khi đã qua đủ audio, motion, temporal,
  continuity, boundary và 4 chiều Vision đều >= 0.98. Candidate yếu hơn vẫn
  dùng đủ tối đa 3 take để so sánh.
- Anchor được tạo theo kiểu streaming ngay trước shot thay vì render hết toàn
  bộ anchor trước khi có video đầu tiên. Video giữ tối đa 3 take và dừng sớm
  chỉ khi candidate đã qua toàn bộ gate visual/motion/continuity/audio.
- Poll provider local mặc định 2 giây thay vì 15 giây. Log UI chỉ ghi thay đổi
  progress theo bậc 10%, gộp dòng lặp và hiển thị khoảng thời gian bắt
  đầu/kết thúc; raw log vẫn copy được để debug.
- Khi Phosphene đang bận hoặc mất kết nối tạm thời, Studio chuyển `WAITING_EXTERNAL` và tự chạy tiếp khi provider idle; job Studio có ID được re-attach, job manual không bị cancel nhầm.
- Pause/cancel dừng đúng job Phosphene và abort request Ollama/ComfyUI đang chạy; checkpoint đã duyệt vẫn Resume được.
- GPU lock lưu PID, process-start marker và lease token. Resume chỉ đợi khi PID còn sống, không tạo worker trùng; lock PID đã chết sẽ được tự dọn. Lần `pnpm start` thứ hai sẽ thoát ngay mà không chạy queue ẩn, còn job cũ bị `blocked` chỉ vì lỗi handoff lock sẽ được retry an toàn và có giới hạn.
- Xóa project/job đang chạy sẽ dừng provider trước rồi xóa vĩnh viễn queue/archive record, Blueprint, checkpoint, media/output, audio, subtitle, export và file gốc Phosphene mà Studio xác định sở hữu. Không còn thao tác chỉ ẩn checkpoint. Nút “Mở thư mục” mở đúng thư mục project local trên máy.
- Job `blocked`, `interrupted`, `paused`, `cancelled` luôn hiển thị nút xóa vĩnh viễn, kể cả khi không thể Resume.
- C2PA-ready provenance sidecar.
- FCPXML, EDL, CSV, JSON timeline.

## Lệnh kiểm tra

```sh
pnpm test
pnpm run typecheck
pnpm run test:server
pnpm run test:smoke
pnpm run doctor
```

Studio không cam kết chất lượng model kín, native 2K/4K, semantic lip-sync hay
chất lượng âm nhạc trước khi chạy thật trên máy. Final vẫn cần human review.

## Benchmark render thật trên M1 Max

```sh
pnpm run benchmark:live --preflight
pnpm run benchmark:live
```

Benchmark dùng Phosphene + Ollama để tạo phim 15 giây, 2560×1440, 30 FPS, High.
Kịch bản có nhân vật tái xuất, thoại Anh, phụ đề Anh/Việt, nhạc nền đi kèm repo
và Foley qua H3 Add Sound. Mỗi shot dùng tối đa ba lần thử và dừng sớm khi
candidate đã đạt ngưỡng xuất sắc cùng mọi QA cứng.
Lệnh preflight kiểm tra model, hàng đợi và khóa GPU. Phosphene chỉ cung cấp ETA
cho các shot H3, nên thời gian render toàn phim được đo trong lần chạy.

Xem tiến độ trong `workspace/<project>/state.json`. Khi lệnh kết thúc,
`workspace/benchmarks/<project>/report.json` ghi máy, kết quả preflight, thời
gian theo công đoạn, số take đầu đạt trên tổng take đầu đã chấm, số lần thử lại
và loudness của MP4 cuối. Các bản render nằm trong `workspace/<project>/exports/`.
Khi xem/nghe, ghi nhận tính nhất quán nhân vật và phục trang, diễn xuất và nhịp
dựng, độ rõ và đồng bộ lời thoại, thời điểm Foley, cân bằng và cảm xúc của nhạc.

## Khảo sát kiến trúc với Codex

Chạy từ thư mục gốc của repo. Cài Graphify CLI bằng [uv](https://docs.astral.sh/uv/)
nếu máy chưa có `graphify`. Phiên bản đã kiểm tra là `0.9.109`.

```sh
uv tool install graphifyy==0.9.109
graphify install --project --platform agents

python3 "${CODEX_HOME:-$HOME/.codex}/skills/.system/skill-installer/scripts/install-skill-from-github.py" \
  --repo tt-a1i/archify --ref v3.3.4 --path archify archify-pr \
  --dest .agents/skills --method download
```

Trong phiên Codex mới, gọi `$graphify` để tra cứu quan hệ giữa các thành phần,
`$archify` để tạo sơ đồ hoặc xem kết quả phân tích, và `$archify-pr` để chuẩn
bị walkthrough cho PR. Để tạo lại các báo cáo local:

```sh
GRAPHIFY_BACKEND=none graphify extract . --code-only --max-workers 4
GRAPHIFY_BACKEND=none graphify cluster-only . --no-label

ARCHIFY_UPDATE_CHECK_DISABLED=1 node .agents/skills/archify/bin/archify.mjs \
  code-analysis prepare . --config .archify.config.json \
  --language ts --out .archify/repo-analysis
```

Mở `graphify-out/graph.html` hoặc `.archify/repo-analysis/analysis/repo.analysis.html`.
Graphify lập chỉ mục mã local bằng AST. Archify phân tích JS/TS trong `src/` và
`scripts/` và có thể nhúng trích đoạn mã vào HTML. Git bỏ qua các báo cáo và
ba thư mục skill đã cài. [Graphify](https://github.com/Graphify-Labs/graphify) ·
[Archify v3.3.4](https://github.com/tt-a1i/archify/releases/tag/v3.3.4)

## Tài liệu

- [Nâng cấp v4.1](docs/UPGRADE-V410.md)
- [Profile video tham chiếu](docs/REFERENCE-STUDY-V401.md)
- [Art direction](docs/ART-DIRECTION-V35.md)
- [Model matrix](docs/MODEL-MATRIX.md)
- [Cấu hình nâng cao](docs/ADVANCED.md)
- [ChatGPT Director](docs/CHATGPT-DIRECTOR.md)
- [ComfyUI](docs/COMFYUI.md)
