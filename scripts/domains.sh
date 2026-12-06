#!/usr/bin/env bash
# Domain availability probe against RDAP (the registry protocol), not a scraper.
#   npm run domains -- ampworkshop theampworkshop mybrand
# Pass name stems; it checks .com plus useful alternates. A 404 means the
# registry has no object for the name, which reads as "not registered" - it does
# NOT mean "available at a normal price". Registrars hold back premium and
# reserved names, so confirm the price in the registrar cart before you decide.
set -euo pipefail

TLDs=(com co io net shop)
stems=("$@")

if [ ${#stems[@]} -eq 0 ]; then
  stems=(ampworkshop ebikeclinic ebikemedic ebikebench)
fi

for stem in "${stems[@]}"; do
  for tld in "${TLDs[@]}"; do
    d="${stem}.${tld}"
    code=$(curl -sL -o /dev/null -w "%{http_code}" --max-time 20 "https://rdap.org/domain/${d}" || echo "000")
    case "$code" in
      404) printf '  AVAILABLE   %s\n' "$d" ;;
      200) printf '  taken       %s\n' "$d" ;;
      302) printf '  no-rdap     %s  (TLD has no public RDAP; check a registrar)\n' "$d" ;;
      429) printf '  rate-limit  %s  (rdap.org throttles hard - rerun in a minute)\n' "$d" ;;
      *)   printf '  unknown(%s) %s\n' "$code" "$d" ;;
    esac
    # rdap.org starts returning 429 after a handful of quick requests.
    sleep 5
  done
done
