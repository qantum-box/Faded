import "./friends-startup.js";
import { ready } from "./client-classes.js";
await ready;
await import("./friends.js");
