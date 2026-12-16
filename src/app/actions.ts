"use server";

import { updateTag } from "next/cache";

/** Bouton « Actualiser » : invalide immédiatement les données GitHub en cache. */
export async function refreshAction() {
  updateTag("github");
}
