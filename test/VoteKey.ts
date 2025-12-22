import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { VoteKey, VoteKey__factory } from "../types";

type Signers = {
  deployer: HardhatEthersSigner;
  alice: HardhatEthersSigner;
  bob: HardhatEthersSigner;
};

async function deployFixture() {
  const factory = (await ethers.getContractFactory("VoteKey")) as VoteKey__factory;
  const contract = (await factory.deploy()) as VoteKey;
  const address = await contract.getAddress();
  return { contract, address };
}

describe("VoteKey", function () {
  let signers: Signers;
  let voteKey: VoteKey;
  let contractAddress: string;

  before(async function () {
    const ethSigners = await ethers.getSigners();
    signers = {
      deployer: ethSigners[0],
      alice: ethSigners[1],
      bob: ethSigners[2],
    };
  });

  beforeEach(async function () {
    if (!fhevm.isMock) {
      this.skip();
    }

    ({ contract: voteKey, address: contractAddress } = await deployFixture());
  });

  it("creates a poll, accepts encrypted votes, finalizes, decrypts, and publishes results", async function () {
    await fhevm.initializeCLIApi();
    const latestBlock = await ethers.provider.getBlock("latest");
    const start = latestBlock?.timestamp ?? Math.floor(Date.now() / 1000);
    const end = start + 3600;

    const createTx = await voteKey
      .connect(signers.deployer)
      .createPoll("Treasury vote", "Allocate the budget", ["Build", "Research", "Ops"], start, end);
    await createTx.wait();

    const encryptedVote1 = await fhevm
      .createEncryptedInput(contractAddress, signers.alice.address)
      .add32(1)
      .encrypt();
    await voteKey
      .connect(signers.alice)
      .castVote(0, encryptedVote1.handles[0], encryptedVote1.inputProof);

    const encryptedVote2 = await fhevm
      .createEncryptedInput(contractAddress, signers.bob.address)
      .add32(2)
      .encrypt();
    await voteKey.connect(signers.bob).castVote(0, encryptedVote2.handles[0], encryptedVote2.inputProof);

    expect(await voteKey.hasVoted(0, signers.alice.address)).to.eq(true);

    await ethers.provider.send("evm_increaseTime", [4000]);
    await ethers.provider.send("evm_mine", []);

    await voteKey.finalizePoll(0);

    const handles = await voteKey.getResultHandles(0);
    const handleHexes = handles.map((h) => ethers.hexlify(h));

    const decrypted = await fhevm.publicDecrypt(handleHexes);
    const decodedCounts = handleHexes.map((h) => Number(decrypted.clearValues[h] ?? decrypted.clearValues[h.toLowerCase()]));
    expect(decodedCounts).to.deep.eq([0, 1, 1]);

    const publishTx = await voteKey.publishResults(0, decrypted.abiEncodedClearValues, decrypted.decryptionProof);
    await publishTx.wait();

    const storedCounts = await voteKey.getPublishedCounts(0);
    expect(storedCounts.map((v) => Number(v))).to.deep.eq(decodedCounts);
  });

  it("blocks duplicate voting attempts", async function () {
    await fhevm.initializeCLIApi();
    const now = Math.floor(Date.now() / 1000);
    const end = now + 5000;

    await voteKey.connect(signers.deployer).createPoll("Dup test", "Ensure single vote", ["A", "B"], now, end);

    const encryptedVote = await fhevm
      .createEncryptedInput(contractAddress, signers.alice.address)
      .add32(0)
      .encrypt();
    await voteKey.connect(signers.alice).castVote(0, encryptedVote.handles[0], encryptedVote.inputProof);

    await expect(
      voteKey.connect(signers.alice).castVote(0, encryptedVote.handles[0], encryptedVote.inputProof),
    ).to.be.revertedWithCustomError(voteKey, "AlreadyVoted");
  });
});
