import { ImageResponse } from "next/og";

import { SendloomMark } from "@/components/sendloom-logo";

export const size = {
  width: 180,
  height: 180
};

export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(<SendloomMark idPrefix="apple" size={size.width} />, size);
}
