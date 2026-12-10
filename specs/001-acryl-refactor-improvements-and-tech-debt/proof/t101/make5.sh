set -u
export PATH=$HOME/_projects/acryl-gates/node-v24.19.0-linux-x64/bin:$PATH
R=$HOME/scratch-t101; export HOME=$R/home ACRYL_HOME=$R/home/.acryl
mkdir -p $R/apps; cd $R/apps
A=$R/cli/node_modules/.bin/acryl
make() { n=$1; id=$2; s=$(date +%s.%N); $A make $n --from $id --no-start > $R/make-$n.log 2>&1; rc=$?; echo "$n rc=$rc $(echo "$(date +%s.%N) - $s" | bc)s"; [ $rc -ne 0 ] && tail -8 $R/make-$n.log; }
make cc acryl.control-center
make ade acryl.ade
make crm acrylblends.small-crm
make chat acrylblends.chat
make csv acrylblends.csv-explorer
ls $R/apps $ACRYL_HOME
