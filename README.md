# CrowdTrust
### Hệ thống phát hiện gian lận trong gọi vốn cộng đồng bằng Trí tuệ nhân tạo và Blockchain

## 1. Giới thiệu

**CrowdTrust** là hệ thống nguyên mẫu hỗ trợ phát hiện và cảnh báo gian lận trong hoạt động gọi vốn cộng đồng (crowdfunding), kết hợp Machine Learning, phân tích mạng lưới giao dịch và công nghệ Blockchain.

Hệ thống được xây dựng với ba phân hệ chính:

- **AI:** Phân tích dữ liệu chiến dịch, hành vi giao dịch và đánh giá nguy cơ gian lận.
- **BLOCKCHAIN:** Quản lý chiến dịch, giao dịch quyên góp và trạng thái rủi ro thông qua Smart Contract.
- **WEBSITE:** Cung cấp giao diện theo dõi chiến dịch, kết quả phân tích và tương tác với ví MetaMask.

Dự án phục vụ mục đích nghiên cứu, thử nghiệm và trình diễn kỹ thuật.

## 2. Công nghệ sử dụng

| Phân hệ | Công nghệ |
|---|---|
| AI | Python, FastAPI, scikit-learn, Random Forest, NetworkX |
| Blockchain | Solidity, Hardhat, Ethers.js, Ethereum Sepolia |
| Website | HTML, CSS, JavaScript, MetaMask |
| Tích hợp | REST API, Oracle Bridge, Ethereum RPC |

## 3. Cấu trúc dự án

```text
crowdfunding-fraud-detection/
├── AI/
│   ├── api.py
│   ├── fraud_engine.py
│   ├── train_model.py
│   ├── campaigns.csv
│   └── ...
│
├── BLOCKCHAIN/
│   ├── contracts/
│   │   └── Crowdfunding.sol
│   ├── scripts/
│   ├── oracle/
│   ├── artifacts_export/
│   ├── hardhat.config.js
│   ├── hardhat.sepolia.config.js
│   ├── package.json
│   └── ...
│
├── WEBSITE/
│   ├── index.html
│   ├── index.sepolia.html
│   ├── js/
│   ├── tv3_preview/
│   └── ...
│
└── README.md
```

## 4. Các chức năng chính

### 4.1. Phân hệ AI

- Xử lý và phân tích dữ liệu chiến dịch gọi vốn.
- Trích xuất đặc trưng từ lịch sử giao dịch và mối liên hệ giữa các ví.
- Sử dụng Random Forest để dự đoán mức độ rủi ro.
- Phân tích cấu trúc mạng lưới giao dịch bằng NetworkX.
- Cung cấp kết quả dự đoán qua FastAPI.
- Hỗ trợ thử nghiệm các kịch bản gian lận và đánh giá mô hình.

### 4.2. Phân hệ Blockchain

- Quản lý thông tin chiến dịch bằng Smart Contract Solidity.
- Ghi nhận giao dịch quyên góp trên blockchain.
- Lưu trữ và cập nhật điểm rủi ro thông qua tài khoản Oracle.
- Hỗ trợ trạng thái cảnh báo và đóng băng chiến dịch có nguy cơ cao.
- Ngăn thao tác rút tiền đối với chiến dịch đang ở trạng thái FROZEN.
- Kiểm thử trên Hardhat Local và Ethereum Sepolia Testnet.

### 4.3. Phân hệ Website

- Hiển thị thông tin và trạng thái chiến dịch.
- Trực quan hóa kết quả đánh giá rủi ro từ AI.
- Tích hợp MetaMask để kết nối ví.
- Hỗ trợ thao tác Donate và theo dõi dữ liệu blockchain.
- Cung cấp giao diện minh họa các cảnh báo và kịch bản phát hiện gian lận.

## 5. Kiến trúc hoạt động

```text
          Dữ liệu chiến dịch và giao dịch
                       |
                       v
                AI / FastAPI
                       |
             Đánh giá điểm rủi ro
                       |
                       v
                 Oracle Bridge
                       |
                       v
              Blockchain / Smart Contract
                       |
                       v
                Website / MetaMask
```

Trong mô hình tích hợp, AI tính toán điểm rủi ro; Oracle có trách nhiệm gửi kết quả lên Smart Contract thông qua giao dịch blockchain.

Việc cập nhật lên blockchain là thao tác riêng, không đồng nghĩa mọi dự đoán AI đều tự động được ghi on-chain.

## 6. Hướng dẫn chạy thử

### 6.1. Yêu cầu môi trường

- Python và các thư viện của phân hệ AI.
- Node.js, npm và Hardhat.
- Trình duyệt hỗ trợ MetaMask.
- VS Code và tiện ích Live Server (khuyến nghị).
- Kết nối mạng khi sử dụng Ethereum Sepolia.

### 6.2. Chạy AI API

Mở terminal trong thư mục `AI`, cài đặt thư viện theo cấu hình của phân hệ và chạy:

```powershell
python -m uvicorn api:app --host 127.0.0.1 --port 8000
```

API chạy tại:

`http://127.0.0.1:8000`

Tài liệu API:

`http://127.0.0.1:8000/docs`

### 6.3. Chuẩn bị Blockchain

Mở terminal trong thư mục `BLOCKCHAIN`:

```powershell
npm install
```

Để chạy blockchain thử nghiệm cục bộ:

```powershell
npx hardhat node
```

Các thao tác triển khai, kiểm tra Smart Contract và cập nhật Oracle được thực hiện qua script tương ứng trong thư mục `scripts/`.

Đối với Sepolia, cần cấu hình RPC và thông tin ký giao dịch riêng trong môi trường an toàn. Không lưu private key hoặc mật khẩu trong repository.

### 6.4. Chạy Website

Mở thư mục `WEBSITE` bằng VS Code và sử dụng Live Server.

Các trang trình diễn chính:

- `index.html`: Giao diện chính.
- `index.sepolia.html`: Giao diện kết nối Ethereum Sepolia.
- `tv3_preview/`: Một số giao diện minh họa và thử nghiệm bổ sung.

Khi dùng MetaMask, cần chọn mạng blockchain tương ứng với giao diện đang chạy.

## 7. Minh chứng tích hợp trên Ethereum Sepolia

Hệ thống đã được thử nghiệm trên mạng Ethereum Sepolia.

**Thông tin triển khai:**

- **Mạng:** Ethereum Sepolia Testnet
- **Chain ID:** `11155111`
- **Smart Contract:** `0xCEbD911c0491000C288Cf8De8c5120560Cc800a3`

[Kiểm tra Smart Contract trên Sepolia Etherscan](https://sepolia.etherscan.io/address/0xCEbD911c0491000C288Cf8De8c5120560Cc800a3)

**Kịch bản kiểm chứng C004:**

- AI trả về điểm rủi ro: **98/100**.
- Mức rủi ro: **HIGH**.
- Oracle gửi kết quả lên Ethereum Sepolia.
- Smart Contract cập nhật trạng thái chiến dịch thành **FROZEN**.

[Giao dịch Oracle cập nhật điểm rủi ro C004](https://sepolia.etherscan.io/tx/0x4448630df39e19647e383093e6c3fc38913a092a08990d295f9f3e1caba38a51)

Ngoài ra, giao diện MetaMask đã được kiểm tra với giao dịch quyên góp bằng Sepolia ETH trên mạng thử nghiệm.

## 8. Dữ liệu và phạm vi đánh giá

Bộ dữ liệu sử dụng trong quá trình thực nghiệm là **dữ liệu mô phỏng**, bao gồm 300 chiến dịch và hơn 25.000 giao dịch được sinh phục vụ nghiên cứu.

Các kết quả đánh giá phản ánh khả năng phát hiện trên tập dữ liệu và kịch bản thử nghiệm, không đại diện cho độ chính xác thực tế của hệ thống khi triển khai trên dữ liệu crowdfunding ngoài đời.

Các kịch bản Hardhat Local, AI API và Ethereum Sepolia có thể sử dụng những nguồn dữ liệu hoặc trạng thái blockchain khác nhau. Không mặc định mọi chiến dịch xuất hiện trên Website đều đã được tạo trên Smart Contract.

## 9. Giới hạn hiện tại

CrowdTrust là hệ thống nguyên mẫu, chưa phải nền tảng gọi vốn thương mại hoàn chỉnh.

Một số giới hạn:

- Dữ liệu đánh giá chủ yếu được mô phỏng.
- Quá trình Oracle ghi điểm lên blockchain cần được kích hoạt theo luồng tích hợp.
- Một số giao diện thử nghiệm sử dụng dữ liệu minh họa.
- Chưa triển khai đầy đủ cơ chế xác minh danh tính và quy trình kiểm duyệt vận hành thực tế.
- Chưa thực hiện đánh giá bảo mật toàn diện cho môi trường production.

## 10. Mục đích sử dụng

Dự án được xây dựng để phục vụ học tập, nghiên cứu và trình diễn việc kết hợp AI với Blockchain trong phát hiện gian lận gọi vốn cộng đồng.

**CrowdTrust — Hướng tới sự minh bạch và tin cậy trong hoạt động gọi vốn cộng đồng.**# crowdfunding-fraud-detection
CrowdTrust - Phát hiện gian lận trong gọi vốn cộng đồng bằng Machine Learning và Blockchain
