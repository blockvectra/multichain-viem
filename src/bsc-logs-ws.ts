import { createPublicClient, http, webSocket, type Log } from "viem";
import { bsc } from "viem/chains";

const API_BASE_URL = "https://api.blockvectra.com/v1";
const WS_BASE_URL = "wss://api.blockvectra.com/v1";
const CHAIN_SLUG = "bsc_mainnet";
// PancakeSwap V2 WBNB/BUSD pair on BSC Mainnet (high-activity example address)
const SAMPLE_CONTRACT = "0x58F876857a02D6762E0101bb5C46A8c1ED44Dc16" as const;

interface ChainMetadata {
  chain: string;
  max_logs_block_range: number;
  ws: boolean;
}

/**
 * Fetches live chain limits from /v1/chains so eth_getLogs chunking never
 * exceeds the chain's configured max_logs_block_range.
 */
async function getChainMetadata(chainSlug: string): Promise<ChainMetadata> {
  const res = await fetch(`${API_BASE_URL}/chains`);
  if (!res.ok) {
    throw new Error(`Failed to fetch /v1/chains: HTTP ${res.status}`);
  }
  const body = (await res.json()) as { chains: ChainMetadata[] };
  const found = body.chains.find((c) => c.chain === chainSlug);
  if (!found) {
    throw new Error(`Chain ${chainSlug} not found in /v1/chains`);
  }
  return found;
}

/**
 * Queries eth_getLogs across an arbitrary block window by chunking requests
 * to at most maxRange blocks per RPC call.
 */
export async function getChunkedLogs(
  client: ReturnType<typeof createPublicClient>,
  address: `0x${string}`,
  fromBlock: bigint,
  toBlock: bigint,
  maxRange: bigint,
): Promise<Log[]> {
  const results: Log[] = [];
  let cursor = fromBlock;
  while (cursor <= toBlock) {
    const chunkEnd = cursor + maxRange - 1n < toBlock ? cursor + maxRange - 1n : toBlock;
    const logs = await client.getLogs({
      address,
      fromBlock: cursor,
      toBlock: chunkEnd,
    });
    results.push(...logs);
    cursor = chunkEnd + 1n;
  }
  return results;
}

async function main() {
  const apiKey = process.env.BLOCKVECTRA_API_KEY?.trim();
  if (!apiKey) {
    console.error("Set BLOCKVECTRA_API_KEY first. Get a free $3 key: https://blockvectra.com/en/get-api-key/?ref=gh-multichain-viem");
    process.exit(1);
  }

  const meta = await getChainMetadata(CHAIN_SLUG);
  const maxRange = BigInt(Math.max(1, Math.min(meta.max_logs_block_range || 1000, 1000)));

  const httpClient = createPublicClient({
    chain: bsc,
    transport: http(`${API_BASE_URL}/${CHAIN_SLUG}`, {
      fetchOptions: { headers: { "x-api-key": apiKey } },
    }),
  });

  const latest = await httpClient.getBlockNumber();
  const windowBlocks = 200n;
  const fromBlock = latest > windowBlocks ? latest - windowBlocks : 0n;
  console.log(`[BSC] Latest block: ${latest}. Fetching chunked logs [${fromBlock}..${latest}] (chunk=${maxRange})...`);

  const logs = await getChunkedLogs(httpClient, SAMPLE_CONTRACT, fromBlock, latest, maxRange);
  console.log(`[BSC] Retrieved ${logs.length} logs across ${windowBlocks + 1n} blocks.`);

  if (!meta.ws) {
    console.log("[BSC] WebSocket not advertised for this chain; exiting.");
    return;
  }

  console.log("[BSC] Subscribing to newHeads via WebSocket (stopping after 2 blocks)...");
  const wsClient = createPublicClient({
    chain: bsc,
    transport: webSocket(`${WS_BASE_URL}/${CHAIN_SLUG}?api_key=${encodeURIComponent(apiKey)}`),
  });

  await new Promise<void>((resolve, reject) => {
    let seen = 0;
    const timeout = setTimeout(() => {
      unwatch();
      resolve();
    }, 15_000);

    const unwatch = wsClient.watchBlockNumber({
      onBlockNumber(blockNumber) {
        seen += 1;
        console.log(`[BSC WS] newHead #${seen}: ${blockNumber}`);
        if (seen >= 2) {
          clearTimeout(timeout);
          unwatch();
          resolve();
        }
      },
      onError(err) {
        clearTimeout(timeout);
        unwatch();
        reject(err);
      },
    });
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
