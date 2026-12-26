import { createClient } from "@supabase/supabase-js";

const url = "https://swriqkfhblugdgoynsou.supabase.co";
const key = "sb_publishable_MuS6XqjSB6WYenQZH2dSFg_BKv7FbWz";

// Read before createClient, which clears the reset-link details from the address bar
const hash = new URLSearchParams(window.location.hash.slice(1));
export const isRecoveryLink = hash.get("type") === "recovery";
export const linkError = hash.get("error_description");

export const supabase = createClient(url, key);
