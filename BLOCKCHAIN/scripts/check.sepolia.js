import { network } from "hardhat";

const { ethers } = await network.create();
const [wallet] = await ethers.getSigners();

const chainId = Number(
    (await ethers.provider.getNetwork()).chainId
);

if (chainId !== 11155111) {
    throw new Error("Sai mang! Khong phai Sepolia.");
}

const balance = await ethers.provider.getBalance(wallet.address);

console.log("NETWORK: SEPOLIA");
console.log("CHAIN ID:", chainId);
console.log("WALLET:", wallet.address);
console.log("BALANCE:", ethers.formatEther(balance), "SepETH");
