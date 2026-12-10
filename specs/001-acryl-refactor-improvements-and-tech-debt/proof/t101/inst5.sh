set -u
export PATH=$HOME/_projects/acryl-gates/node-v24.19.0-linux-x64/bin:$PATH
R=$HOME/scratch-t101; export HOME=$R/home ACRYL_HOME=$R/home/.acryl
A=$R/cli/node_modules/.bin/acryl
for n in cc ade crm chat csv; do $A apps add $R/apps/$n 2>&1 | tail -1; done
$A apps
s=$(date +%s.%N); $A apps reinstall > $R/reinstall.log 2>&1; echo "reinstall rc=$? $(echo "$(date +%s.%N) - $s" | bc)s"; tail -30 $R/reinstall.log
