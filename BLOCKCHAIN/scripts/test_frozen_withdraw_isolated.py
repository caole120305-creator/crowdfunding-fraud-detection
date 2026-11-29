import json
from pathlib import Path
from web3 import Web3

root = Path(__file__).resolve().parents[1]
dep = json.loads((root / "artifacts_export/deployment.json").read_text())
abi = json.loads((root / "artifacts_export/Crowdfunding.abi.json").read_text())

w3 = Web3(Web3.HTTPProvider(dep["rpcUrl"]))
assert w3.is_connected(), "Hardhat chua chay"
assert w3.eth.chain_id == 31337, "Sai blockchain"
assert dep["contractAddress"].lower() == "0x9fe46736679d2d9a65f0992f2272de9f3c7fa6e0", "Sai contract"

c = w3.eth.contract(
    address=Web3.to_checksum_address(dep["contractAddress"]),
    abi=abi
)

accounts = w3.eth.accounts
creator = accounts[2]
donor = accounts[3]
oracle = Web3.to_checksum_address(dep["oracle"])

assert oracle.lower() in [a.lower() for a in accounts], "Oracle khong duoc mo khoa"
assert c.functions.oracle().call().lower() == oracle.lower(), "Sai Oracle"

cid = next(
    (f"C{i:03d}" for i in range(901, 1000)
     if not c.functions.campaigns(f"C{i:03d}").call()[12]),
    None
)
assert cid, "Khong con ID test"

goal = w3.to_wei("0.001", "ether")

def send(fn, sender, value=0):
    tx = fn.transact({"from": sender, "value": value})
    receipt = w3.eth.wait_for_transaction_receipt(tx, timeout=60)
    assert receipt.status == 1, "Transaction failed"
    return w3.to_hex(tx)

print("TEST CAMPAIGN:", cid, flush=True)

send(c.functions.createCampaign(cid, goal, 20), creator)
donate_tx = send(c.functions.donate(cid), donor, goal)
send(c.functions.updateRiskScore(cid, 5, "LOW", []), oracle)

# Dam bao chien dich da het han
state = c.functions.campaigns(cid).call()
deadline = int(state[5])
now = int(w3.eth.get_block("latest").timestamp)

if now < deadline:
    w3.provider.make_request("evm_increaseTime", [deadline - now + 1])
    w3.provider.make_request("evm_mine", [])

state = c.functions.campaigns(cid).call()

assert state[1].lower() == creator.lower()
assert state[3] >= state[2], "Chua dat goal"
assert state[4] == goal, "Escrow khong dung"
assert w3.eth.get_block("latest").timestamp >= state[5]
assert state[8] == 1 and state[9] and not state[11]

# Positive control: NORMAL phai cho phep withdraw
c.functions.withdraw(cid).call({"from": creator})
print("NORMAL: WITHDRAW ALLOWED (eth_call only)")

# Freeze campaign bang Oracle test
freeze_tx = send(
    c.functions.updateRiskScore(cid, 98, "HIGH", []),
    oracle
)

frozen = c.functions.campaigns(cid).call()
assert frozen[8] == 3, "Campaign chua FROZEN"
assert frozen[4] == goal, "Escrow da thay doi"

# Negative control: FROZEN phai tu choi
try:
    c.functions.withdraw(cid).call({"from": creator})
except Exception as exc:
    msg = str(exc)
    assert "Campaign frozen due to high risk" in msg, msg
    print("FROZEN: WITHDRAW BLOCKED")
    print("REVERT:", "Campaign frozen due to high risk")
else:
    raise AssertionError("LOI: FROZEN van rut duoc!")

after = c.functions.campaigns(cid).call()
assert after[4] == goal and not after[11]

print("ESCROW:", w3.from_wei(after[4], "ether"), "ETH test")
print("DONATE_TX:", donate_tx)
print("FREEZE_TX:", freeze_tx)
print("RESULT: PASS - FROZEN prevents creator withdrawal")
