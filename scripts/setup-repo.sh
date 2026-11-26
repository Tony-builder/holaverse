#!/usr/bin/env bash
# Thiết lập repo GitHub của HolaVerse theo quy trình chuẩn.
#
# Cách dùng (chạy ở thư mục gốc repo, sau khi đã push bộ file này lên main):
#   scripts/setup-repo.sh OWNER/REPO FOUNDER_GH [TECHLEAD_GH] [--solo]
#
#   OWNER/REPO   ví dụ: holaverse/holaverse
#   FOUNDER_GH   tài khoản GitHub của Founder (không có @)
#   TECHLEAD_GH  tài khoản GitHub của Tech Lead, bỏ trống khi chưa có
#   --solo       giai đoạn một người: vẫn bắt buộc PR + CI, nhưng không đòi người duyệt
#                (GitHub không cho tự duyệt PR của mình). Chạy lại không có --solo khi có Tech Lead.
#
# Cần: gh (đã gh auth login với quyền admin repo), perl, awk.
set -euo pipefail

SOLO=0
ARGS=()
for a in "$@"; do
  case "$a" in
    --solo) SOLO=1 ;;
    -h|--help) sed -n '2,15p' "$0"; exit 0 ;;
    *) ARGS+=("$a") ;;
  esac
done

REPO="${ARGS[0]:-}"
FOUNDER="${ARGS[1]:-}"
TECHLEAD="${ARGS[2]:-}"
NOTION_TASKS_DB_ID="423acf902d96812aabdde45351b54ee0"

if [[ -z "$REPO" || -z "$FOUNDER" ]]; then
  echo "Thiếu tham số. Xem: $0 --help" >&2
  exit 1
fi
if [[ -z "$TECHLEAD" && $SOLO -eq 0 ]]; then
  echo "Chưa có TECHLEAD_GH: tự chuyển sang chế độ --solo."
  SOLO=1
fi

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

say() { printf '\n== %s\n' "$*"; }
warn() { printf '  ! %s\n' "$*" >&2; }

gh api "repos/$REPO" --jq .full_name >/dev/null 2>&1 || { echo "Không truy cập được $REPO. Chạy 'gh auth login' (cần quyền admin repo) rồi thử lại." >&2; exit 1; }

# 1. Điền tài khoản vào CODEOWNERS và link báo lỗ hổng
say "Cập nhật CODEOWNERS và ISSUE_TEMPLATE/config.yml"
perl -pi -e "s/\@FOUNDER_GH/\@${FOUNDER}/g" .github/CODEOWNERS
if [[ -n "$TECHLEAD" ]]; then
  perl -pi -e "s/\@TECHLEAD_GH/\@${TECHLEAD}/g" .github/CODEOWNERS
else
  perl -pi -e 's/ \@TECHLEAD_GH//g' .github/CODEOWNERS
fi
perl -pi -e "s#github.com/OWNER/REPO/#github.com/${REPO}/#g" .github/ISSUE_TEMPLATE/config.yml
echo "  Đã sửa file cục bộ. Nhớ commit và mở PR cho thay đổi này."

# 2. Cách merge: chỉ squash, tự xoá nhánh
say "Cài đặt merge"
gh repo edit "$REPO" \
  --enable-squash-merge \
  --enable-merge-commit=false \
  --enable-rebase-merge=false \
  --delete-branch-on-merge \
  --enable-auto-merge >/dev/null && echo "  Squash merge, tự xoá nhánh, auto-merge: bật"

# 3. Nhãn
say "Nhãn theo .github/labels.yml"
awk '
  /^- name:/        { sub(/^- name:[ ]*/, ""); name=$0 }
  /^  color:/       { sub(/^  color:[ ]*/, ""); gsub(/"/, ""); color=$0 }
  /^  description:/ { sub(/^  description:[ ]*/, ""); print name "\t" color "\t" $0 }
' .github/labels.yml | while IFS=$'\t' read -r name color desc; do
  gh label create "$name" --color "$color" --description "$desc" --force -R "$REPO" >/dev/null \
    && echo "  $name" || warn "Không tạo được nhãn $name"
done

# 4. Biến và secret cho Notion sync
say "Notion sync"
gh variable set NOTION_TASKS_DB_ID --body "$NOTION_TASKS_DB_ID" -R "$REPO" >/dev/null \
  && echo "  NOTION_TASKS_DB_ID: đã đặt"
if gh secret list -R "$REPO" 2>/dev/null | grep -q '^NOTION_TOKEN'; then
  echo "  NOTION_TOKEN: đã có"
elif [[ -t 0 ]]; then
  echo "  Dán Notion integration token (gõ sẽ không hiện ra):"
  gh secret set NOTION_TOKEN -R "$REPO"
else
  warn "Chưa có NOTION_TOKEN. Chạy: gh secret set NOTION_TOKEN -R $REPO"
fi

# 5. Bảo mật mức repo
say "Cảnh báo bảo mật"
gh api -X PUT "repos/$REPO/vulnerability-alerts" >/dev/null 2>&1 && echo "  Dependabot alerts: bật" || warn "Không bật được Dependabot alerts"
gh api -X PUT "repos/$REPO/automated-security-fixes" >/dev/null 2>&1 && echo "  Dependabot security updates: bật" || warn "Không bật được security updates"
gh api -X PUT "repos/$REPO/private-vulnerability-reporting" >/dev/null 2>&1 && echo "  Báo lỗ hổng riêng tư: bật" || warn "Không bật được báo lỗ hổng riêng tư"

# 6. Bảo vệ nhánh main
say "Bảo vệ nhánh main"
if ! gh api "repos/$REPO/branches/main" >/dev/null 2>&1; then
  warn "Chưa có nhánh main. Push bộ file lên main trước rồi chạy lại script."
  exit 0
fi

if [[ $SOLO -eq 1 ]]; then
  APPROVALS=0; CODEOWNER_REVIEW=false; CHECKS='"CI","PR lint","Sensitive review"'
  echo "  Chế độ solo: bắt buộc PR + CI; chỉ PR nhạy cảm của người khác (kể cả Dependabot) cần Founder duyệt."
else
  APPROVALS=1; CODEOWNER_REVIEW=true; CHECKS='"CI","PR lint","Sensitive review"'
  echo "  Chế độ đội: 1 người duyệt, code owner review, vùng nhạy cảm cần 2."
fi

if ! gh api -X PUT "repos/$REPO/branches/main/protection" --input - >/dev/null 2>/tmp/hv-protect.err <<JSON
{
  "required_status_checks": { "strict": true, "contexts": [${CHECKS}] },
  "enforce_admins": true,
  "required_pull_request_reviews": {
    "required_approving_review_count": ${APPROVALS},
    "dismiss_stale_reviews": true,
    "require_code_owner_reviews": ${CODEOWNER_REVIEW}
  },
  "restrictions": null,
  "required_linear_history": true,
  "required_conversation_resolution": true,
  "allow_force_pushes": false,
  "allow_deletions": false
}
JSON
then
  warn "Không đặt được bảo vệ nhánh: $(head -c 300 /tmp/hv-protect.err)"
  warn "Repo private trên gói GitHub Free không có bảo vệ nhánh. Sinh viên có thể nhận GitHub Pro miễn phí qua GitHub Student Developer Pack."
  exit 1
fi
echo "  Đã bảo vệ main: cấm push thẳng, cấm force push, bắt buộc check ${CHECKS}"

say "Xong. Việc còn lại:"
echo "  - Commit thay đổi CODEOWNERS/config.yml qua một PR."
echo "  - Trên Notion: kết nối integration với database Công việc (••• → Connections)."
[[ $SOLO -eq 1 ]] && echo "  - Khi Tech Lead vào: chạy lại  $0 $REPO $FOUNDER <techlead>"
exit 0
