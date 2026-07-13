// PointDlg.cpp : implementation file
//

#include "stdafx.h"
#include "TestTcpIp.h"
#include "PointDlg.h"


// CPointDlg dialog

IMPLEMENT_DYNAMIC(CPointDlg, CDialog)

CPointDlg::CPointDlg(TCHAR* pTitle, int nDevice, int nPoint, CWnd* pParent /*=NULL*/)
	: CDialog(CPointDlg::IDD, pParent)
	, m_szTitle( pTitle )
	, m_nDevice(nDevice>0?nDevice:1)
	, m_nPoint(nPoint)
{

}

CPointDlg::~CPointDlg()
{
}

void CPointDlg::DoDataExchange(CDataExchange* pDX)
{
	CDialog::DoDataExchange(pDX);
	DDX_Text(pDX, IDC_DEVICE, m_nDevice);
	DDV_MinMaxInt(pDX, m_nDevice, 0, 128);
	DDX_Control(pDX, IDC_DEVICE_SPN, m_spnDevice);
	DDX_Text(pDX, IDC_POINT, m_nPoint);
	DDV_MinMaxInt(pDX, m_nPoint, 1, 256);
	DDX_Control(pDX, IDC_POINT_SPN, m_spnPoint);
}


BEGIN_MESSAGE_MAP(CPointDlg, CDialog)
END_MESSAGE_MAP()


// CPointDlg message handlers

BOOL CPointDlg::OnInitDialog()
{
	CDialog::OnInitDialog();

	SetWindowText( m_szTitle );
	m_spnDevice.SetRange(0, 128 );
	m_spnPoint.SetRange(1, 264 );

	return TRUE;  // return TRUE unless you set the focus to a control
	// EXCEPTION: OCX Property Pages should return FALSE
}
