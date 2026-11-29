import { network } from "hardhat";
import {
  readFileSync, writeFileSync, mkdirSync, existsSync
} from "node:fs";

const output = "artifacts_export/deployment.sepolia.json";

if (existsSync(output)) {
  throw new Error("Sepolia deployment da ton tai. Khong deploy trung.");
}

const { ethers } = await network.create();
const [owner] = await ethers.getSigners();
const oracleAddress = process.env.SEPOLIA_ORACLE_ADDRESS;

if (!ethers.isAddress(oracleAddress || "")) {
  throw new Error("Chua dat SEPOLIA_ORACLE_ADDRESS");
}

const chainId = Number((await ethers.provider.getNetwork()).chainId);
if (chainId !== 11155111) {
  throw new Error("Sai mang: khong phai Sepolia");
}

const balance = await ethers.provider.getBalance(owner.address);
console.log("Deployer:", owner.address);
console.log("Balance:", ethers.formatEther(balance), "SepETH");

if (balance < ethers.parseEther("0.02")) {
  throw new Error("Vi deploy chua du 0.02 SepETH du phong");
}

console.log("Oracle:", oracleAddress);
console.log("Dang deploy Crowdfunding...");

const contract = await ethers.deployContract(
  "Crowdfunding", [oracleAddress], owner
);
await contract.waitForDeployment();

const contractAddress = await contract.getAddress();
const artifact = JSON.parse(readFileSync(
  "artifacts/contracts/Crowdfunding.sol/Crowdfunding.json",
  "utf8"
));

mkdirSync("artifacts_export", { recursive: true });

writeFileSync(
  "artifacts_export/Crowdfunding.sepolia.abi.json",
  JSON.stringify(artifact.abi, null, 2) + "\n"
);

const deployment = {
  contractAddress,
  rpcUrl: "https://rpc.sepolia.ethpandaops.io",
  chainId,
  owner: owner.address,
  oracle: oracleAddress,
  deploymentTx: contract.deploymentTransaction()?.hash,
  seededCampaignIds: []
};

const save = () => writeFileSync(
  output, JSON.stringify(deployment, null, 2) + "\n"
);

save();
console.log("CONTRACT:", contractAddress);
console.log("DEPLOY TX:", deployment.deploymentTx);

// 7 ngay de chien dich con hoat dong khi demo ngay mai
const seeds = [
  ["C001", "0.005"],
  ["C002", "0.005"],
  ["C004", "0.005"]
];

for (const [id, goal] of seeds) {
  const tx = await contract.createCampaign(
    id, ethers.parseEther(goal), 7 * 86400
  );
  await tx.wait();
  deployment.seededCampaignIds.push(id);
  save();
  console.log("CREATED:", id, tx.hash);
}

console.log("SEPOLIA DEPLOY SUCCESS");
console.log("https://sepolia.etherscan.io/address/" + contractAddress);
