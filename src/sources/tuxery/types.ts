import { z } from "zod";
import { PROJECT_LINK_TYPES } from "../types";

/**
 * What a page id chosen by a publisher (or by Tuxery) may look like:
 * lowercase letters, digits and single hyphens. No `:` and no `.`, so it
 * can never equal a `source:name` id or a Flatpak reverse-DNS one: the only
 * ids it can meet are a snap's bare name, see `buildAppId`.
 */
export const PAGE_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const HttpsUrl = z.url({ protocol: /^https$/ });

const PageRefSchema = z.object({
  source: z.string().describe('A PackageSourceId, e.g. "snap-snapcraft".'),
  appId: z.string().describe("SourcedPackage.appId on that source."),
});

/**
 * One publisher page: a file of tuxery/publisher-pages (`pages/<key>.json`),
 * approved before it lands there. It either attaches to packages other
 * sources list (`attachTo`) and corrects their page, or attaches to nothing
 * and makes a page of its own. See docs/publisher-pages.md.
 */
export const PublisherPageSchema = z
  .strictObject({
    writtenBy: z
      .enum(["publisher", "tuxery"])
      .describe(
        "Who wrote this page: the software's own publisher, or Tuxery correcting a page nobody claimed.",
      ),
    attachTo: z
      .array(PageRefSchema)
      .default([])
      .describe(
        "The packages whose page this one corrects. The first one the catalog lists decides the page. Empty: this page stands alone.",
      ),
    id: z
      .string()
      .regex(PAGE_ID_PATTERN)
      .optional()
      .describe("The page's id (/app/<id>/), replacing the one picked from its packages."),
    name: z.string().min(1).optional(),
    summary: z.string().min(1).optional().describe("One line, shown on cards."),
    description: z.string().min(1).optional().describe("The long description, plain text."),
    homepage: HttpsUrl.optional(),
    iconUrl: HttpsUrl.optional(),
    screenshots: z.array(HttpsUrl).min(1).optional(),
    license: z.string().min(1).optional().describe("An SPDX expression when there is one."),
    developer: z.string().min(1).optional(),
    links: z.partialRecord(z.enum(PROJECT_LINK_TYPES), HttpsUrl).optional(),
    type: z.enum(["app", "game"]).optional(),
    category: z
      .string()
      .min(1)
      .optional()
      .describe("One of Tuxery's own category labels for that type (docs/categories.md)."),
  })
  .superRefine((page, ctx) => {
    if (page.attachTo.length > 0) return;
    for (const field of ["id", "name", "summary", "homepage", "type", "category"] as const) {
      if (page[field] === undefined) {
        ctx.addIssue({
          code: "custom",
          path: [field],
          message: `required on a page that attaches to nothing (it has no other source to take it from)`,
        });
      }
    }
  })
  .meta({
    title: "Publisher page",
    description:
      "One page written by a software's publisher, or by Tuxery, for tuxery/catalog: pages/<key>.json in tuxery/publisher-pages.",
  });

export type PublisherPage = z.infer<typeof PublisherPageSchema>;

/** A page with the key its file is named after: its identity across edits, whatever id it asks for. */
export interface KeyedPublisherPage {
  key: string;
  page: PublisherPage;
}
