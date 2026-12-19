import { mount } from "svelte";
import "./app.css";
import Tone from "./Tone.svelte";

// The room tone page, served at /tone for the device at the mixer. It is its own small entry so a
// laptop that has never opened Etí loads only this, not the whole app.
mount(Tone, { target: document.getElementById("tone") as HTMLElement });
