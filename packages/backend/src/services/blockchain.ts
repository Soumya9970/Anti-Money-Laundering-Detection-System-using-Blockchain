import { createPublicClient, createWalletClient, http, Address } from "viem";
import { sepolia } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";

import AMLRegistryABI from '../../../contracts/out/AMLRegistry.sol/AMLRegistry.json';

/* ---------------- Setup clients ---------------- */

const account = privateKeyToAccount(
  process.env.PRIVATE_KEY as `0x${string}`
);

const publicClient = createPublicClient({
  chain: sepolia,
  transport: http(process.env.RPC_URL),
});

const walletClient = createWalletClient({
  account,
  chain: sepolia,
  transport: http(process.env.RPC_URL),
});

const contractAddress = process.env.CONTRACT_ADDRESS as Address;

/* ---------------- Blockchain Service ---------------- */

export class BlockchainService {

  async registerCustomer(
    walletAddress: Address,
    customerId: string,
    kycHash: string
  ) {

    const { request } = await publicClient.simulateContract({
      address: contractAddress,
      abi: AMLRegistryABI.abi,
      functionName: "registerCustomer",
      args: [walletAddress, customerId, kycHash as `0x${string}`],
      account,
    });

    const hash = await walletClient.writeContract(request);

    const receipt = await publicClient.waitForTransactionReceipt({ hash });

    return {
      success: true,
      txHash: hash,
      receipt,
    };
  }

  async verifyCustomer(walletAddress: Address) {

    const { request } = await publicClient.simulateContract({
      address: contractAddress,
      abi: AMLRegistryABI.abi,
      functionName: "verifyCustomer",
      args: [walletAddress],
      account,
    });

    const hash = await walletClient.writeContract(request);

    await publicClient.waitForTransactionReceipt({ hash });

    return {
      success: true,
      txHash: hash,
    };
  }

  async recordTransaction(
    txId: string,
    from: Address,
    to: Address,
    amount: bigint,
    category: string
  ) {

    const { request } = await publicClient.simulateContract({
      address: contractAddress,
      abi: AMLRegistryABI.abi,
      functionName: "recordTransaction",
      args: [txId as `0x${string}`, from, to, amount, category],
      account,
    });

    const hash = await walletClient.writeContract(request);

    const receipt = await publicClient.waitForTransactionReceipt({ hash });

    /* Check suspicious activity events */

    const logs = await publicClient.getLogs({
      address: contractAddress,
      event: {
          type: "event",
          name: "SuspiciousActivity",
          inputs: []
      },
      fromBlock: receipt.blockNumber,
      toBlock: receipt.blockNumber,
    });

    return {
      success: true,
      txHash: hash,
      isFlagged: logs.length > 0,
    };
  }

  async getCustomer(walletAddress: Address) {

    const customer = await publicClient.readContract({
      address: contractAddress,
      abi: AMLRegistryABI.abi,
      functionName: "getCustomer",
      args: [walletAddress],
    });

    return customer;
  }
}

export const blockchainService = new BlockchainService();