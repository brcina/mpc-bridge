// Link check for the Markdown files: relative links and #anchors must point to something that exists.
// Offline on purpose: the check must not depend on other people's websites.
import remarkValidateLinks from "remark-validate-links";

export default { plugins: [[remarkValidateLinks, { repository: false }]] };
