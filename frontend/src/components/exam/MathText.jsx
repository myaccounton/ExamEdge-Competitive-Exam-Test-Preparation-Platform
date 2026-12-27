import React from "react";
import katex from "katex";

function Formula({children,displayMode=false}){
  const ref=React.useRef(null);
  React.useEffect(()=>{
    katex.render(String(children??""),ref.current,{
      displayMode,throwOnError:false,trust:false,maxSize:12,maxExpand:500
    });
  },[children,displayMode]);
  return <span ref={ref}/>;
}
export const InlineMath=Formula;
export const BlockMath=props=><Formula {...props} displayMode/>;
