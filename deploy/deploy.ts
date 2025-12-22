import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  if (hre.network.name === "sepolia") {
    if (!process.env.PRIVATE_KEY || !process.env.INFURA_API_KEY) {
      throw new Error("Set PRIVATE_KEY and INFURA_API_KEY in .env before deploying to sepolia.");
    }
  }
  const { deployer } = await hre.getNamedAccounts();
  const { deploy } = hre.deployments;

  const deployedVoteKey = await deploy("VoteKey", {
    from: deployer,
    log: true,
  });

  console.log(`VoteKey contract: `, deployedVoteKey.address);
};
export default func;
func.id = "deploy_voteKey"; // id required to prevent reexecution
func.tags = ["VoteKey"];
