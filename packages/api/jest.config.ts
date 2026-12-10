const { createDefaultPreset } = require("ts-jest");

/** @type {import('jest').Config} */
module.exports = {
  ...createDefaultPreset({
    isolatedModules: true,
  }),
  rootDir: "../..",
  roots: ["<rootDir>/packages/api/src"],
  testRegex: ".*\\.spec\\.ts$",
  testEnvironment: "node",
  collectCoverageFrom: ["packages/api/src/**/*.(t|s).ts"],
  coverageDirectory: "coverage/api",
  moduleNameMapper: {
    "^@erp/shared$": "<rootDir>/packages/shared/src/index.ts",
    "^@erp/shared/(.*)$": "<rootDir>/packages/shared/src/$1",
  },
};
