
/**
 * 计时器时间转换，单位是毫秒
 * @param time 
 * @returns 
 */
export function formatTime (time: number, hour: boolean = true): string {
  const totalSeconds = Math.floor(time / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return  hour ? `${numberToTimeString(hours)}:${numberToTimeString(minutes)}:${numberToTimeString(seconds)}` : 
    `${numberToTimeString(minutes)}:${numberToTimeString(seconds)}`
}

/**
 * 时间戳转换为yyyy-mm-dd hh:mm:ss
 * @param timestamp 
 * @returns 
 */
export function formatTimestamp(timestamp: number): string {
  const date = new Date(timestamp);
  
  const year: number = date.getFullYear();
  const month: string = numberToTimeString(date.getMonth() + 1);
  const day: string = numberToTimeString(date.getDate());
  const hours: string = numberToTimeString(date.getHours());
  const minutes: string = numberToTimeString(date.getMinutes());
  const seconds: string = numberToTimeString(date.getSeconds());
  
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
}

function numberToTimeString (num: number): string {
  if (num < 10) {
    return '0' + num;
  }
  return num.toString();
}