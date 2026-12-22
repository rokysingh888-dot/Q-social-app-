import { createClient } from "@supabase/supabase-js";

const url = "https://swriqkfhblugdgoynsou.supabase.co";
const key = "sb_publishable_MuS6XqjSB6WYenQZH2dSFg_BKv7FbWz";

export const supabase = createClient(url, key);
