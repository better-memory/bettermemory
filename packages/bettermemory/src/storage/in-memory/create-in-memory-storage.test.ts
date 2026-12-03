import { testStorage } from "../../testing/test-storage.ts";
import { inMemory } from "./create-in-memory-storage.ts";

testStorage("inMemory", inMemory);
