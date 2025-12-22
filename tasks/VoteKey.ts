import { task } from "hardhat/config";
import type { TaskArguments } from "hardhat/types";

task("task:address", "Prints the VoteKey address").setAction(async (_taskArguments: TaskArguments, hre) => {
  const deployment = await hre.deployments.get("VoteKey");
  console.log(`VoteKey address: ${deployment.address}`);
});

task("task:create-poll", "Create a new poll")
  .addParam("title", "Poll title")
  .addParam("description", "Poll description")
  .addParam("options", "Comma separated list of options (2-4)")
  .addParam("start", "Start timestamp (seconds)")
  .addParam("end", "End timestamp (seconds)")
  .setAction(async (taskArguments: TaskArguments, hre) => {
    const optionList = (taskArguments.options as string)
      .split(",")
      .map((item: string) => item.trim())
      .filter(Boolean);
    if (optionList.length < 2 || optionList.length > 4) {
      throw new Error("Provide between 2 and 4 options");
    }

    const startTime = Number(taskArguments.start);
    const endTime = Number(taskArguments.end);
    if (!Number.isInteger(startTime) || !Number.isInteger(endTime)) {
      throw new Error("Start and end must be integer timestamps");
    }

    const signer = (await hre.ethers.getSigners())[0];
    const deployment = await hre.deployments.get("VoteKey");
    const contract = await hre.ethers.getContractAt("VoteKey", deployment.address);

    const tx = await contract.connect(signer).createPoll(taskArguments.title, taskArguments.description, optionList, startTime, endTime);
    console.log(`Creating poll... tx=${tx.hash}`);
    await tx.wait();
    console.log("Poll created");
  });

task("task:vote", "Cast an encrypted vote")
  .addParam("poll", "Poll id")
  .addParam("option", "Option index starting at 0")
  .setAction(async (taskArguments: TaskArguments, hre) => {
    await hre.fhevm.initializeCLIApi();

    const pollId = Number(taskArguments.poll);
    const optionIndex = Number(taskArguments.option);
    if (!Number.isInteger(pollId) || !Number.isInteger(optionIndex)) {
      throw new Error("poll and option must be integers");
    }

    const signer = (await hre.ethers.getSigners())[0];
    const deployment = await hre.deployments.get("VoteKey");
    const contract = await hre.ethers.getContractAt("VoteKey", deployment.address);

    const encryptedInput = await hre.fhevm
      .createEncryptedInput(deployment.address, signer.address)
      .add32(optionIndex)
      .encrypt();

    const tx = await contract
      .connect(signer)
      .castVote(pollId, encryptedInput.handles[0], encryptedInput.inputProof);

    console.log(`Submitting vote... tx=${tx.hash}`);
    await tx.wait();
    console.log(`Vote submitted for option ${optionIndex}`);
  });

task("task:finalize", "Finalize poll and open public decryption")
  .addParam("poll", "Poll id")
  .setAction(async (taskArguments: TaskArguments, hre) => {
    const pollId = Number(taskArguments.poll);
    const signer = (await hre.ethers.getSigners())[0];
    const deployment = await hre.deployments.get("VoteKey");
    const contract = await hre.ethers.getContractAt("VoteKey", deployment.address);

    const tx = await contract.connect(signer).finalizePoll(pollId);
    console.log(`Finalizing poll... tx=${tx.hash}`);
    await tx.wait();
    console.log("Poll finalized");
  });

task("task:public-results", "Decrypt results publicly (no on-chain write)")
  .addParam("poll", "Poll id")
  .setAction(async (taskArguments: TaskArguments, hre) => {
    await hre.fhevm.initializeCLIApi();
    const pollId = Number(taskArguments.poll);

    const deployment = await hre.deployments.get("VoteKey");
    const contract = await hre.ethers.getContractAt("VoteKey", deployment.address);
    const handles = await contract.getResultHandles(pollId);
    const handlesHex = handles.map((h: string) => hre.ethers.hexlify(h));

    const result = await hre.fhevm.publicDecrypt(handlesHex);
    console.log(`Handles: ${handlesHex.join(",")}`);
    console.log("Decoded counts:");
    handlesHex.forEach((h, idx) => {
      const value = result.clearValues[h] ?? result.clearValues[h.toLowerCase()];
      console.log(`  option ${idx}: ${value?.toString()}`);
    });
  });

task("task:publish-results", "Verify public decryption proof and publish on-chain")
  .addParam("poll", "Poll id")
  .setAction(async (taskArguments: TaskArguments, hre) => {
    await hre.fhevm.initializeCLIApi();
    const pollId = Number(taskArguments.poll);

    const signer = (await hre.ethers.getSigners())[0];
    const deployment = await hre.deployments.get("VoteKey");
    const contract = await hre.ethers.getContractAt("VoteKey", deployment.address);
    const handles = await contract.getResultHandles(pollId);
    const handlesHex = handles.map((h: string) => hre.ethers.hexlify(h));

    const decryption = await hre.fhevm.publicDecrypt(handlesHex);
    const counts = handlesHex.map((h: string, index: number) => {
      const value = decryption.clearValues[h] ?? decryption.clearValues[h.toLowerCase()];
      if (value === undefined) {
        throw new Error(`Missing decrypted value for handle ${index}`);
      }
      return value;
    });

    console.log(`Publishing results for poll ${pollId}: ${counts.map((v) => v.toString()).join(",")}`);
    const tx = await contract
      .connect(signer)
      .publishResults(pollId, decryption.abiEncodedClearValues, decryption.decryptionProof);
    console.log(`Publishing... tx=${tx.hash}`);
    await tx.wait();
    console.log("Results published");
  });
