import React, { useState } from "react";
import { Flex, Image, Typography } from "antd";

import default_avatar from "../../assets/default_avatar.png";

export const LoginComponent: React.FC = () => {

  const [avatarImage] = useState(default_avatar);

  return <div style={{ width: "76px", height: "29px", backgroundColor: "#F8FAFF", borderRadius: "50px", right: "20px", position: "absolute", display: "none"}}>
    <Flex>
      <Image src={avatarImage} style={{ width: "22px", height: "22px"}} ></Image>
      <Typography.Text style={{ color: "#444444", marginTop: "3px", marginLeft: "5px" }}>未登录</Typography.Text>
    </Flex>
  </div>
}