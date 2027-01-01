import { Controller, Get, Param, Res } from "@nestjs/common";
import type { Response } from "express";
import { randomBytes } from "node:crypto";
import { isFlowInviteToken, renderFlowInvitePage } from "./flow-invite-page.js";

@Controller("flow")
export class FlowInvitePageController {
  @Get("invite/:token")
  page(@Param("token") token: string, @Res() res: Response) {
    const nonce = randomBytes(18).toString("base64");
    res.set({
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
      "Content-Security-Policy": `default-src 'none'; style-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    });
    if (!isFlowInviteToken(token)) {
      res.status(404).type("text").send("Convite inválido.");
      return;
    }
    res.status(200).type("html").send(renderFlowInvitePage(token, nonce));
  }
}
