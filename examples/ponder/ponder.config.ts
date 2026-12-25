import { createConfig } from "ponder";
import { http } from "viem";

const apiKey = process.env.BLOCKVECTRA_API_KEY;
if (!apiKey) {
  throw new Error("Set BLOCKVECTRA_API_KEY before running Ponder");
}

export default createConfig({
  networks: {
    ethereum: {
      chainId: 1,
      transport: http(`https://api.blockvectra.com/v1/eth_mainnet/${apiKey}`),
    },
    base: {
      chainId: 8453,
      transport: http(`https://api.blockvectra.com/v1/base_mainnet/${apiKey}`),
    },
    ink: {
      chainId: 57073,
      transport: http(`https://api.blockvectra.com/v1/ink_mainnet/${apiKey}`),
    },
    robinhood: {
      chainId: 4663,
      transport: http(`https://api.blockvectra.com/v1/robinhood_mainnet/${apiKey}`),
    },
  },
});
