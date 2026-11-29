import { network } from "hardhat";
import { readFileSync } from "node:fs";

const { ethers } = await network.create();
const dep = JSON.parse(readFileSync(
  "artifacts_export/deployment.sepolia.json", "utf8"
));

const chainId = Number((await ethers.provider.getNetwork()).chainId);
if (chainId !== 11155111) throw Error("Sai mang");

const code = await ethers.provider.getCode(dep.contractAddress);
if (code === "0x") throw Error("Khong tim thay contract");

const contract = await ethers.getContractAt(
  "Crowdfunding", dep.contractAddress
);

console.log("SEPOLIA CONTRACT: OK");
console.log("ADDRESS:", dep.contractAddress);
console.log("ORACLE:", await contract.oracle());

for (const id of ["C001", "C002", "C004"]) {
  const c = await contract.campaigns(id);
  console.log(id, "EXISTS:", c[12], "STATUS:", Number(c[8]));
}

const balance = await ethers.provider.getBalance(dep.oracle);
console.log("ORACLE BALANCE:", ethers.formatEther(balance), "SepETH");
