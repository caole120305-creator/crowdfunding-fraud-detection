import { network } from "hardhat";
import { readFileSync } from "node:fs";

const { ethers } = await network.create();
const [signer] = await ethers.getSigners();

const dep = JSON.parse(
  readFileSync("artifacts_export/deployment.sepolia.json", "utf8")
);

const cid = "C004";
const expectedContract = "0xCEbD911c0491000C288Cf8De8c5120560Cc800a3";
const expectedOracle = "0x926d65Ede7e6C3B6CE3De5ed25aF1fCA8deCEE77";

const chain = Number((await ethers.provider.getNetwork()).chainId);

if (chain !== 11155111 ||
    dep.contractAddress.toLowerCase() !== expectedContract.toLowerCase() ||
    signer.address.toLowerCase() !== expectedOracle.toLowerCase()) {
  throw Error("SAI MANG, CONTRACT HOAC ORACLE - DUNG LAI");
}

const contract = await ethers.getContractAt(
  "Crowdfunding", dep.contractAddress
);

if ((await contract.oracle()).toLowerCase() !== expectedOracle.toLowerCase()) {
  throw Error("ORACLE KHONG KHOP SMART CONTRACT");
}

// Lay diem AI that tu API TV1
const response = await fetch("http://127.0.0.1:8000/predict", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ campaign_id: cid }),
  signal: AbortSignal.timeout(30000)
});

if (!response.ok) {
  throw Error("AI API ERROR: " + response.status);
}

const ai = await response.json();
const score = ai.risk_score;
const level = ai.risk_level;
const wallets = ai.suspicious_wallets;

if (
  ai.campaign_id !== cid ||
  score !== 98 ||
  level !== "HIGH" ||
  !Array.isArray(wallets) ||
  !wallets.every(w => typeof w === "string")
) {
  throw Error("AI KHONG TRA VE DU LIEU C004 MONG DOI - DUNG LAI");
}

const before = await contract.campaigns(cid);

console.log("NETWORK: SEPOLIA");
console.log("CAMPAIGN:", cid);
console.log("AI SCORE:", score);
console.log("AI LEVEL:", level);
console.log("ONCHAIN SCORE:", Number(before[6]));
console.log("ONCHAIN STATUS:", Number(before[8]));

if (!before[12] || before[11] ||
    before[9] || Number(before[8]) !== 0) {
  throw Error("C004 KHONG CON O TRANG THAI UNSCORED - DUNG LAI");
}

if (process.env.SEPOLIA_C004_COMMIT !== "YES") {
  console.log("PREVIEW OK - CHUA GUI GIAO DICH");
  process.exit(0);
}

// Ghi diem AI len Sepolia
const tx = await contract.updateRiskScore(cid, score, level, wallets);
console.log("TX_HASH:", tx.hash);
console.log("ETHERSCAN:", "https://sepolia.etherscan.io/tx/" + tx.hash);

const receipt = await tx.wait(1);
if (!receipt || receipt.status !== 1) {
  throw Error("ORACLE TRANSACTION FAILED");
}

const after = await contract.campaigns(cid);

if (Number(after[6]) !== 98 || Number(after[8]) !== 3) {
  throw Error("TRANSACTION CONFIRMED NHUNG TRANG THAI KHONG DUNG");
}

console.log("BLOCK:", receipt.blockNumber);
console.log("ONCHAIN SCORE:", Number(after[6]));
console.log("ONCHAIN STATUS: FROZEN");
console.log("SEPOLIA ORACLE SUCCESS");
