import { network } from "hardhat";

const { ethers } = await network.create();
const [signer] = await ethers.getSigners();

const expected = "0x926d65Ede7e6C3B6CE3De5ed25aF1fCA8deCEE77";
const chainId = Number((await ethers.provider.getNetwork()).chainId);

if (chainId !== 11155111) throw Error("Sai mang");
if (signer.address.toLowerCase() !== expected.toLowerCase()) {
  throw Error("SAI PRIVATE KEY ORACLE - KHONG TIEP TUC");
}

const balance = await ethers.provider.getBalance(signer.address);

console.log("ORACLE SEPOLIA: OK");
console.log("ADDRESS:", signer.address);
console.log("BALANCE:", ethers.formatEther(balance), "SepETH");
